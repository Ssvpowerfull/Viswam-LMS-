"""
Enterprise OMR scanner orchestrator.

Pipeline:
  load → quality (raw) → localize (ArUco | document+corners) →
  enhance → bubble metrics → confidence → assemble JSON
"""

from __future__ import annotations

import os
import sys

import cv2
import numpy as np

from . import _engine as eng
from .aruco import detect_aruco_corners
from .bubble_detector import (
    bubble_fill_score,
    bubble_metrics,
    bubble_metrics_fast,
    build_darkness_map,
    compute_global_threshold,
    ink_emphasis_gray,
    px_from_norm,
    _metrics_at,
)
from .grid_align import build_alignment
from .grid_offset import (
    estimate_column_offsets,
    estimate_grid_offset,
    estimate_header_offset,
    estimate_header_zone_offsets,
    estimate_roll_column_offsets,
    offset_for_question,
)
from .confidence import pick_single, pick_winner, finalize_roll_number
from .constants import (
    FALLBACK_ABS_THRESHOLD,
    LOW_SCAN_CONFIDENCE_ERROR,
    MIN_ROLL_CONFIDENCE,
    MIN_SCAN_CONFIDENCE,
    ROLL_NUMBER_REJECT_ERROR,
    WARP_VERIFICATION_ERROR,
)
from .detector import localize_sheet
from .grader import build_success_payload
from .preprocess import enhance_for_bubbles
from .quality import evaluate_quality, laplacian_variance
from .template_loader import bubble_radius_px, load_template, read_image_any, template_size
from .yolo_fallback import refine_uncertain_bubbles


# Re-exports for CLI / tests compatibility
ROLL_NUMBER_REJECT_ERROR = ROLL_NUMBER_REJECT_ERROR
WARP_VERIFICATION_ERROR = WARP_VERIFICATION_ERROR
MIN_SCAN_CONFIDENCE = MIN_SCAN_CONFIDENCE


def quick_check(image_path, template_path):
    """Live auto-capture poll — delegated to battle-tested engine stages."""
    return eng.quick_check(image_path, template_path)


def scan(image_path, template_path, save_corrected_path=None):
    if not os.path.exists(image_path):
        return {'ok': False, 'error': f'Image not found: {image_path}'}

    template = load_template(template_path)
    img = read_image_any(image_path)
    if img is None:
        return {'ok': False, 'error': f'Could not read image: {image_path}'}

    loc = localize_sheet(img, template)
    if not loc.get('ok'):
        return {
            'ok': False,
            'error': loc.get('error') or WARP_VERIFICATION_ERROR,
            'missingCorners': loc.get('missingCorners') or [],
            'localizationMethod': loc.get('method'),
            'aruco': loc.get('aruco'),
        }

    warped = loc['warped']
    aligned = bool(loc.get('aligned'))
    method = loc.get('method') or 'document+corners'
    soft_fallback = bool(loc.get('softCornerFallback'))
    warp_lock = float(loc.get('warpLock') or (0.85 if aligned and not soft_fallback else 0.5))
    if soft_fallback:
        warnings_early = ['corner-refine-soft-fallback']
        if loc.get('missingCorners'):
            warnings_early.append(f"missing-corners:{','.join(loc['missingCorners'])}")
    else:
        warnings_early = []
    warnings_early.append(f'warp-lock:{warp_lock:.2f}')

    if save_corrected_path:
        try:
            os.makedirs(os.path.dirname(save_corrected_path) or '.', exist_ok=True)
            cv2.imwrite(save_corrected_path, warped, [cv2.IMWRITE_JPEG_QUALITY, 90])
        except Exception:
            pass

    enhanced = enhance_for_bubbles(warped)
    # Prefer blue-ink emphasis plane for pen marks on cool-lit paper.
    ink_gray = ink_emphasis_gray(warped)
    # Header (roll/program/test) must use near-raw ink — CLAHE/enhance raises
    # empty-bubble darkness and invents false digits (e.g. short roll → 45_8).
    header_gray = ink_gray
    gray = ink_gray
    mild = enhanced.get('gray')
    if mild is not None:
        gray = np.minimum(gray, mild)
    quality_gray = enhanced.get('enhancedGray')
    if quality_gray is None:
        quality_gray = gray
    W, H = template_size(template)
    radius_px = bubble_radius_px(template)

    # Reject near-black / finger-over-lens captures early
    warped_mean = float(np.mean(gray))
    if warped_mean < 55:
        return {
            'ok': False,
            'error': (
                'Image is too dark to read. Use brighter lighting, hold the phone '
                'steady, and make sure nothing is covering the camera lens.'
            ),
            'qualityScore': 5.0,
            'warnings': ['too-dark-capture', f'warped-mean={warped_mean:.1f}'],
            'localizationMethod': method,
        }

    quality_report = evaluate_quality(quality_gray, corners_ok=True, aligned=aligned)
    qscore = quality_report['qualityScore']
    q_warnings = quality_report['warnings']
    q_reject = quality_report['rejectReason']
    warnings = list(warnings_early) + list(q_warnings)
    if not aligned:
        warnings.append('sheet-boundary-not-detected: recovered via registration-mark refinement')
    if method.startswith('aruco'):
        warnings.append('localized-via-aruco')
    elif loc.get('aruco') and not loc['aruco'].get('ok'):
        warnings.append('aruco-unavailable-fallback-corners')

    blur_var = laplacian_variance(gray)
    if blur_var < 30:
        warnings.append('image-may-be-blurry')

    # Soft quality reject only for catastrophic lighting/blur on warped sheet
    if q_reject and qscore < 40:
        return {
            'ok': False,
            'error': q_reject,
            'qualityScore': round(qscore, 1),
            'warnings': warnings,
            'blurVariance': round(blur_var, 1),
            'localizationMethod': method,
        }

    def _align_trusted(diag: dict) -> bool:
        """Accept a ring fit that is either dense or sparse-but-coherent.

        Wide search windows inflate outlier anchors on a repetitive bubble
        grid, so inlier-*ratio* alone rejects usable fits. Prefer residual +
        absolute inlier count, and reject sparse fits with a large median
        page offset (content shifted under locked corners — column-offset
        handles that better than a bottom-heavy homography).
        """
        inliers = int(diag.get('inliers') or 0)
        residual = float(diag.get('medianResidual') or 999.0)
        anchors = max(int(diag.get('anchors') or 0), 1)
        ratio = inliers / anchors
        if residual > 4.5 or inliers < 25:
            return False
        field_n = int(diag.get('fieldAnchors') or inliers)
        if field_n < 30 and ratio < 0.35:
            med_off = float(diag.get('medianOffset') or 0.0)
            if med_off > 12.0 and ratio < 0.25:
                return False
        if ratio >= 0.50 and inliers >= 80:
            return True
        if inliers >= 30 and residual <= 2.5 and ratio >= 0.20:
            return True
        if inliers >= 40 and residual <= 3.5 and ratio >= 0.25:
            return True
        return False

    # Primary alignment: snap every sample point to the printed bubble rings.
    # Works on blank sheets and corrects drift that varies across the page
    # (folds, soft warps) which a single global offset cannot.
    align_field, align_diag = build_alignment(gray, template)
    align_trusted = False
    if align_field is not None and _align_trusted(align_diag):
        align_trusted = True
        warnings.append(
            f"ring-align:anchors={align_diag['anchors']}"
            f":inliers={align_diag['inliers']}:res={align_diag['medianResidual']}"
        )
    else:
        # Default / weak fit — try a modestly wider window once, then fall
        # through to fast column-offset (avoid search=34; it blew the 30s
        # Node spawn timeout on phone photos).
        retry_field, retry_diag = build_alignment(gray, template, search=22)
        if retry_field is not None and _align_trusted(retry_diag):
            align_field, align_diag = retry_field, retry_diag
            align_trusted = True
            warnings.append(
                f"ring-align-retry:anchors={align_diag['anchors']}"
                f":inliers={align_diag['inliers']}:res={align_diag['medianResidual']}"
            )
        else:
            if align_field is not None:
                warnings.append(
                    f"ring-align-rejected:anchors={align_diag['anchors']}"
                    f":inliers={align_diag['inliers']}:res={align_diag.get('medianResidual')}"
                )
            align_field = None
            warnings.append('ring-align-fallback:column-offset')

    off_x = off_y = roll_hdr_x = roll_hdr_y = pt_hdr_x = pt_hdr_y = 0
    column_offsets: dict = {}
    roll_column_offsets: dict = {}
    zone_aligned = False
    if align_field is None:
        # Fallback: pen-mark offsets. Drift often varies by answer column after
        # a soft phone warp, so prefer per-column medians over one global shift.
        # Wider search (±28) — residual after corner lock is commonly 15–30px.
        column_offsets, (off_x, off_y), n_strong = estimate_column_offsets(
            gray, template, search=28, step=2
        )
        if column_offsets or (n_strong >= 8 and (off_x or off_y)):
            zone_aligned = bool(column_offsets)
            col_parts = ','.join(
                f"{a}-{b}:{dx},{dy}" for (a, b), (dx, dy) in sorted(column_offsets.items())
            )
            warnings.append(f'column-offset:global={off_x},{off_y}:n={n_strong}:{col_parts}')
        else:
            off_x, off_y, n_strong = estimate_grid_offset(gray, template, search=28, step=2)
            if n_strong >= 8 and (off_x or off_y):
                warnings.append(f'grid-offset:{off_x},{off_y}:n={n_strong}')

        # Header band often drifts differently from the answer grid — estimate
        # it independently (do not reuse column-1 offset; that misreads roll).
        # The roll grid and the program/test-name block are also spatially
        # separate and can each carry their own residual drift, so they get
        # independent offsets rather than one averaged header-wide shift
        # (averaging can leave both wrong even when each has a confident,
        # individually-findable answer).
        if warp_lock >= 0.40 and not soft_fallback:
            zone_offsets = estimate_header_zone_offsets(header_gray, template, search=24)
            roll_hdr_x, roll_hdr_y, n_roll = zone_offsets.get('roll', (0, 0, 0))
            pt_hdr_x, pt_hdr_y, n_pt = zone_offsets.get('programTest', (0, 0, 0))
            if n_roll >= 4 and (roll_hdr_x or roll_hdr_y):
                warnings.append(f'roll-offset:{roll_hdr_x},{roll_hdr_y}:n={n_roll}')
            else:
                roll_hdr_x, roll_hdr_y = 0, 0
            if n_pt >= 3 and (pt_hdr_x or pt_hdr_y):
                warnings.append(f'program-test-offset:{pt_hdr_x},{pt_hdr_y}:n={n_pt}')
            else:
                pt_hdr_x, pt_hdr_y = 0, 0

            # Even the roll-wide offset (fit across all 100 roll bubbles) can
            # average away real per-column drift in the dense 10x10 grid —
            # same reasoning as answer-column-offset, one level deeper. A
            # column absent from this dict falls back to the roll-wide offset.
            roll_column_offsets = estimate_roll_column_offsets(header_gray, template, search=15)
            if roll_column_offsets:
                col_parts = ','.join(
                    f"{p}:{dx},{dy}" for p, (dx, dy) in sorted(roll_column_offsets.items())
                )
                warnings.append(f'roll-column-offset:{col_parts}')
        elif soft_fallback:
            warnings.append('header-offset-skipped:soft-fallback')

    def px_header(nx, ny, zone: str = 'roll', position: int | None = None):
        x, y = px_from_norm(nx, ny, W, H)
        if align_field is not None:
            return align_field.map_point(x, y)
        if zone == 'programTest':
            return x + pt_hdr_x, y + pt_hdr_y
        if position is not None and position in roll_column_offsets:
            dx, dy = roll_column_offsets[position]
            return x + dx, y + dy
        return x + roll_hdr_x, y + roll_hdr_y

    def px_questions(nx, ny, qnum=None):
        x, y = px_from_norm(nx, ny, W, H)
        if align_field is not None:
            return align_field.map_point(x, y)
        if qnum is not None and column_offsets:
            dx, dy = offset_for_question(column_offsets, (off_x, off_y), int(qnum))
            return x + dx, y + dy
        return x + off_x, y + off_y

    def header_metrics(nx, ny, search: int = 0, zone: str = 'roll', position: int | None = None):
        """Sample header bubble on raw ink gray; optional tiny pen-only search."""
        cx, cy = px_header(nx, ny, zone=zone, position=position)
        center = _metrics_at(header_gray, cx, cy, radius_px)
        if search <= 0:
            return center
        best = center
        best_score = center[1] * (0.45 + 0.55 * center[2]) + center[0] * 40.0
        for dy in range(-search, search + 1, 3):
            for dx in range(-search, search + 1, 3):
                if dx == 0 and dy == 0:
                    continue
                fr, d, lc = _metrics_at(header_gray, cx + dx, cy + dy, radius_px)
                # Never slide onto printed digit glyphs from an empty center
                if center[2] < 0.18 and lc < 0.50:
                    continue
                # Absolute darkness floor was calibrated against clean/synthetic
                # renders (marks reliably >=200). Real photocopies and faint
                # pen strokes can legitimately peak much lower (~110-130) while
                # still being clearly ink relative to their own ring background
                # (lc requirement below is what actually guards against
                # snapping onto printed structure, not this floor).
                if d < FALLBACK_ABS_THRESHOLD * 1.2 or lc < 0.40:
                    continue
                sc = d * (0.45 + 0.55 * lc) + fr * 40.0
                if sc > best_score + 15:
                    best_score = sc
                    best = (fr, d, lc)
        return best

    all_scores = []
    question_metrics = {}
    header_scores = []

    # Pass 1: template (+ header offset). Wider micro-search when we have an
    # offset lock so faint center-dot fills still win over neighbors.
    hdr_search = 8 if (align_trusted or roll_hdr_x or roll_hdr_y or pt_hdr_x or pt_hdr_y) else 0
    roll_positions = []
    for pos in sorted(template['rollNumber'], key=lambda p: p['position']):
        opts = []
        position = pos['position']
        for opt in pos['options']:
            fill_ratio, darkness, local_contrast = header_metrics(
                opt['x'], opt['y'], search=hdr_search, position=position
            )
            score = float(darkness * (0.65 + 0.35 * local_contrast))
            all_scores.append(score)
            header_scores.append(score)
            opts.append((str(opt['digit']), score))
        roll_positions.append(opts)

    program_opts = []
    for p in template['program']:
        fill_ratio, darkness, local_contrast = header_metrics(
            p['x'], p['y'], search=hdr_search, zone='programTest'
        )
        score = float(darkness * (0.65 + 0.35 * local_contrast))
        all_scores.append(score)
        header_scores.append(score)
        program_opts.append((p['label'], score))

    testname_opts = []
    for p in template['testName']:
        fill_ratio, darkness, local_contrast = header_metrics(
            p['x'], p['y'], search=hdr_search, zone='programTest'
        )
        score = float(darkness * (0.65 + 0.35 * local_contrast))
        all_scores.append(score)
        header_scores.append(score)
        testname_opts.append((p['label'], score))

    # Ring-anchored centers make a small ink search safe (off-center fills);
    # column-offset centres are close enough for a modest search too.
    # Unanchored template centres must not search — they'd snap onto labels.
    # Pass-1 search stays tight (≤4) so residual warp does not pull a
    # neighboring option / grid line into a false Multiple Marked. Blank rows
    # get a wider exclusive rescue pass below (≤ half bubble spacing).
    ink_search = 8 if align_trusted else (4 if zone_aligned else 0)
    dark_map = build_darkness_map(gray, radius_px) if ink_search else None
    question_centers: dict[int, list[tuple[str, int, int]]] = {}
    for q in template['questions']:
        opts = []
        qnum = q['number']
        centers = []
        for opt in q['options']:
            cx, cy = px_questions(opt['x'], opt['y'], qnum=qnum)
            centers.append((opt['label'], int(cx), int(cy)))
            if ink_search:
                fill_ratio, darkness, local_contrast = bubble_metrics_fast(
                    gray, dark_map, cx, cy, radius_px, ink_search
                )
            else:
                fill_ratio, darkness, local_contrast = bubble_metrics(
                    gray, cx, cy, radius_px
                )
            all_scores.append(darkness)
            opts.append((opt['label'], fill_ratio, darkness, local_contrast))
        question_centers[q['number']] = centers
        question_metrics[q['number']] = opts

    threshold = compute_global_threshold(all_scores)
    strong_header = sum(1 for s in header_scores if s >= 140)
    if strong_header >= 4:
        header_threshold = compute_global_threshold(header_scores)
        header_threshold = float(min(threshold, max(45.0, header_threshold * 0.92)))
    else:
        # Blank / lightly marked header — keep threshold strict so printed
        # digit rings don't become a fake roll like 0000000000.
        header_threshold = float(max(threshold, 70.0))

    def decode_roll(positions, thr):
        digits, confs, amb = [], [], []
        for idx, opts in enumerate(positions):
            label, conf, ambiguous = pick_single(opts, thr)
            if label is None:
                digits.append('_')
            elif ambiguous:
                digits.append(label)
                amb.append(idx + 1)
            else:
                digits.append(label)
            confs.append(conf)
        return digits, confs, amb

    roll_digits, roll_confidences, roll_ambiguous_positions = decode_roll(
        roll_positions, header_threshold
    )

    # Recover interior gaps once the warp lock itself is trustworthy (a real
    # geometric signal), rather than gating on how many digits already
    # happened to clear the strict first pass — a roll with 3-4 confident
    # digits and a couple of soft gaps (e.g. "4346___6") deserves the same
    # pen-only micro-search as a mostly-filled one. `aligned` (document-
    # boundary detection) is a weaker proxy for warp trust than warp_lock
    # itself, so it's no longer required here. Still never run on soft
    # fallbacks / blank sheets — micro-search would hit printed glyphs.
    filled_n = sum(1 for d in roll_digits if d != '_')
    if (
        (not soft_fallback)
        and filled_n >= 3
        and '_' in roll_digits
        and warp_lock >= 0.55
    ):
        for idx, pos in enumerate(sorted(template['rollNumber'], key=lambda p: p['position'])):
            if roll_digits[idx] != '_':
                continue
            opts = []
            for opt in pos['options']:
                fr, d, lc = header_metrics(opt['x'], opt['y'], search=8, position=pos['position'])
                opts.append((str(opt['digit']), float(d * (0.65 + 0.35 * lc))))
            label, conf, ambiguous = pick_single(opts, header_threshold)
            if label is not None and not ambiguous and conf >= 0.7:
                roll_digits[idx] = label
                roll_confidences[idx] = conf
                warnings.append(f'roll-number-position-{idx + 1}-recovered')

    for idx, d in enumerate(roll_digits):
        if d == '_':
            warnings.append(f'roll-number-position-{idx + 1}-unmarked')
        elif (idx + 1) in roll_ambiguous_positions:
            warnings.append(f'roll-number-position-{idx + 1}-ambiguous')

    roll_info = finalize_roll_number(
        roll_digits, roll_confidences, roll_ambiguous_positions, MIN_ROLL_CONFIDENCE
    )
    roll_number = roll_info['rollNumber']
    roll_mean_conf = float(roll_info['confidence'])
    roll_number_complete = bool(roll_info['complete'])
    roll_ambiguous_positions = list(roll_info.get('ambiguousPositions') or [])
    if not roll_number_complete and roll_info.get('reason') and roll_info['reason'] != 'empty':
        warnings.append(f"roll-number-{roll_info['reason']}")

    # Defer hard reject until after answer decode — short/unclear roll can still
    # keep answer bubbles for the teacher to attach a typed roll number.
    program_label, program_conf, program_ambiguous = pick_single(program_opts, header_threshold)
    if program_label is None and not soft_fallback and warp_lock >= 0.55:
        program_opts = []
        for p in template['program']:
            fr, d, lc = header_metrics(p['x'], p['y'], search=6, zone='programTest')
            program_opts.append((p['label'], float(d * (0.65 + 0.35 * lc))))
        program_label, program_conf, program_ambiguous = pick_single(program_opts, header_threshold)
    if program_label is None:
        warnings.append('program-unmarked')
    elif program_ambiguous:
        warnings.append('program-ambiguous')

    testname_label, testname_conf, testname_ambiguous = pick_single(testname_opts, header_threshold)
    if testname_label is None and not soft_fallback and warp_lock >= 0.55:
        testname_opts = []
        for p in template['testName']:
            fr, d, lc = header_metrics(p['x'], p['y'], search=6, zone='programTest')
            testname_opts.append((p['label'], float(d * (0.65 + 0.35 * lc))))
        testname_label, testname_conf, testname_ambiguous = pick_single(
            testname_opts, header_threshold
        )
    if testname_label is None:
        warnings.append('test-name-unmarked')
    elif testname_ambiguous:
        warnings.append('test-name-ambiguous')

    answers = {}
    answer_details = {}
    decisions = {}
    multi_marked = []
    skipped = []
    uncertain = []

    # Under a shaky registration (soft fallback / weak warp lock / column
    # offset), grid drift and ink bleed from a neighboring bubble can look
    # like a second fill. Raise the local-contrast bar for Multiple Marked.
    lc_gate = 0.35 if zone_aligned else (0.30 if (soft_fallback or warp_lock < 0.55) else 0.20)
    # Wider exclusive rescue for blank rows after a column-offset lock.
    # Half of A–B spacing is ~27px; 14 stays clear of neighbor centers.
    blank_rescue_search = 14 if zone_aligned else 0
    if blank_rescue_search and dark_map is None:
        dark_map = build_darkness_map(gray, radius_px)

    for qnum in sorted(question_metrics.keys()):
        decision = pick_winner(question_metrics[qnum], threshold, lc_gate=lc_gate)
        if (
            decision['status'] in ('blank', 'erased', 'uncertain')
            and blank_rescue_search
            and qnum in question_centers
        ):
            opts = []
            for label, cx, cy in question_centers[qnum]:
                fr, d, lc = bubble_metrics_fast(
                    gray, dark_map, cx, cy, radius_px, blank_rescue_search
                )
                opts.append((label, fr, d, lc))
            retry = pick_winner(opts, threshold, lc_gate=lc_gate)
            ranked = sorted(opts, key=lambda t: -t[2])
            top = ranked[0]
            second = ranked[1] if len(ranked) > 1 else (None, 0.0, 0.0, 0.0)
            # Only promote a decisive single fill — never a rescue multi.
            if (
                retry['status'] == 'answered'
                and top[2] >= 90.0
                and top[3] >= 0.45
                and second[2] < top[2] * 0.55
            ):
                decision = retry
                question_metrics[qnum] = opts
                warnings.append(f'q{qnum}-blank-rescue')

        decisions[qnum] = decision
        status = decision['status']
        # Legacy map: keep multi marks visible; omit uncertain guesses
        if status in ('answered', 'multi'):
            marked = list(decision.get('marked') or [])
        else:
            marked = []
        answers[str(qnum)] = marked
        answer_details[str(qnum)] = {
            'status': status,
            'confidence': decision['confidence'],
            'threshold': decision['threshold'],
            'bubbles': decision['bubbles'],
            'marked': decision.get('marked') or [],
            'candidate': decision.get('candidate'),
        }
        if status == 'multi':
            multi_marked.append(qnum)
        elif status in ('blank', 'erased'):
            skipped.append(qnum)
        elif status == 'uncertain':
            uncertain.append(qnum)
            skipped.append(qnum)

    # Optional YOLO refine for uncertain only
    yolo_updates = refine_uncertain_bubbles(warped, template, uncertain, decisions)
    if yolo_updates:
        for qnum, decision in yolo_updates.items():
            decisions[qnum] = decision
            if decision.get('status') == 'answered':
                answers[str(qnum)] = decision['marked']
                if qnum in uncertain:
                    uncertain.remove(qnum)
                if qnum in skipped:
                    skipped.remove(qnum)

    # Confidence: ignore intentional trailing blanks so a 75/100 sheet isn't
    # capped near ~85–90% by empty Q76–100.
    answered_nums = sorted(int(k) for k, v in answers.items() if v)
    if answered_nums:
        last_q = answered_nums[-1]
        conf_pool = [
            float(decisions[q]['confidence'])
            for q in sorted(decisions.keys())
            if int(q) <= last_q
        ]
    else:
        conf_pool = [float(d['confidence']) for d in decisions.values()]
    scan_confidence = float(np.mean(conf_pool)) if conf_pool else 0.0
    header_parts = []
    if roll_number_complete:
        header_parts.append(roll_mean_conf)
    if program_label is not None:
        header_parts.append(program_conf)
    if testname_label is not None:
        header_parts.append(testname_conf)
    header_conf = float(np.mean(header_parts)) if header_parts else scan_confidence
    # Weight header higher — teachers care most about roll/program/test.
    overall_confidence = float(0.55 * scan_confidence + 0.45 * header_conf)
    if header_parts and min(header_parts) >= 0.95 and scan_confidence >= 0.90:
        overall_confidence = float(min(1.0, max(overall_confidence, 0.97)))

    answered_n = len([1 for a in answers.values() if a])
    total_q = max(len(answers), 1)

    # Only reject obvious mis-reads (printed-9 snap / near-empty decode on a
    # weak soft warp). Incomplete roll + missing program is OK — teacher can type it.
    # Usable warp-lock (≥0.55) with a few answers should not hard-fail.
    roll_nines = (roll_number or '').count('9') >= 5
    weak_soft_lock = warp_lock < 0.55
    garbage = soft_fallback and (
        roll_nines
        or (weak_soft_lock and answered_n < 12 and overall_confidence < 0.55)
        or (weak_soft_lock and answered_n < 8)
        or (answered_n < 3 and overall_confidence < 0.45)
    )
    if garbage:
        return {
            'ok': False,
            'error': (
                'Photo is too tilted or cropped to read reliably. '
                'Retake with the full sheet flat, all 4 black corners visible, and good light.'
            ),
            'scanConfidence': round(overall_confidence, 3),
            'rollNumber': roll_number,
            'rollNumberComplete': False,
            'rollNumberConfidence': round(roll_mean_conf, 3),
            'rollNumberAmbiguousPositions': roll_ambiguous_positions,
            'program': program_label,
            'testName': testname_label,
            'answeredCount': answered_n,
            'warnings': warnings + ['rejected-unreliable-decode'],
            'aligned': aligned,
            'localizationMethod': method,
            'warpLock': round(warp_lock, 3),
            'cornersVerified': False,
            'blurVariance': round(blur_var, 1),
            'threshold': round(float(threshold), 2),
            'qualityScore': round(qscore, 1),
            'qualityChecks': quality_report.get('checks'),
            'correctedImageSaved': bool(save_corrected_path) and os.path.exists(save_corrected_path or ''),
        }

    # Blank / unreadable roll with no salvageable answers → reject.
    # Incomplete roll WITH enough answers → keep sheet; teacher types roll in the app.
    # Ignore a few phantom marks on blank reference sheets.
    min_answers_to_keep = max(3, int(total_q * 0.04))
    if not roll_number_complete and answered_n < min_answers_to_keep:
        hint = roll_info.get('display') or roll_number or '__________'
        reason = roll_info.get('reason') or 'empty'
        detail = {
            'empty': 'No roll-number bubbles detected.',
            'gaps': 'Roll has gaps — fill digits left-to-right with no blank columns in between.',
            'ambiguous': 'Some roll columns have more than one bubble filled.',
            'low-confidence': 'Roll bubbles are too light or unclear.',
        }.get(reason, 'Roll number not clear.')
        return {
            'ok': False,
            'error': f'{detail} Read: {hint}. Fill all used roll columns clearly (left to right).',
            'rollNumber': roll_number,
            'rollNumberComplete': False,
            'rollNumberConfidence': round(roll_mean_conf, 3),
            'rollNumberAmbiguousPositions': roll_ambiguous_positions,
            'warnings': warnings,
            'aligned': aligned,
            'localizationMethod': method,
            'cornersVerified': True,
            'blurVariance': round(blur_var, 1),
            'threshold': round(float(threshold), 2),
            'qualityScore': round(qscore, 1),
            'qualityChecks': quality_report.get('checks'),
            'correctedImageSaved': bool(save_corrected_path) and os.path.exists(save_corrected_path or ''),
        }

    if overall_confidence < MIN_SCAN_CONFIDENCE and answered_n == 0:
        return {
            'ok': False,
            'error': LOW_SCAN_CONFIDENCE_ERROR,
            'scanConfidence': round(overall_confidence, 3),
            'rollNumber': roll_number,
            'rollNumberComplete': roll_number_complete,
            'rollNumberConfidence': round(roll_mean_conf, 3),
            'warnings': warnings,
            'aligned': aligned,
            'localizationMethod': method,
            'cornersVerified': True,
            'blurVariance': round(blur_var, 1),
            'threshold': round(float(threshold), 2),
            'qualityScore': round(qscore, 1),
            'correctedImageSaved': bool(save_corrected_path) and os.path.exists(save_corrected_path or ''),
        }

    if uncertain:
        warnings.append(f'uncertain-answers:{len(uncertain)}')
    if not roll_number_complete:
        warnings.append('roll-number-incomplete-teacher-may-edit')

    return build_success_payload(
        roll_number=roll_number,
        roll_mean_conf=roll_mean_conf,
        roll_number_complete=roll_number_complete,
        roll_ambiguous_positions=roll_ambiguous_positions,
        program_label=program_label,
        program_conf=program_conf,
        testname_label=testname_label,
        testname_conf=testname_conf,
        answers=answers,
        answer_details=answer_details,
        decisions=decisions,
        warnings=warnings,
        overall_confidence=overall_confidence,
        quality=qscore,
        blur_var=blur_var,
        threshold=threshold,
        aligned=aligned,
        method=method,
        save_corrected_path=save_corrected_path,
        multi_marked=multi_marked,
        skipped=skipped,
        uncertain=uncertain,
        quality_checks=quality_report.get('checks'),
    )


def main(argv=None):
    import argparse
    import json

    parser = argparse.ArgumentParser(description='Enterprise OMR bubble-sheet scanner')
    parser.add_argument('image_path')
    parser.add_argument('--template', default=None)
    parser.add_argument('--mode', choices=['full', 'quick'], default='full')
    parser.add_argument('--save-corrected', default=None)
    args = parser.parse_args(argv)

    template = args.template
    if not template:
        template = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            'scripts',
            'omr',
            'omr_template.json',
        )

    if args.mode == 'quick':
        result = quick_check(args.image_path, template)
    else:
        result = scan(args.image_path, template, save_corrected_path=args.save_corrected)

    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
