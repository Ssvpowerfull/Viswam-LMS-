"""
Enterprise OMR scanner orchestrator.

Pipeline:
  load → quality (raw) → localize (ArUco | document+corners) →
  enhance → bubble metrics → confidence → assemble JSON
"""

from __future__ import annotations

import os
import sys
from dataclasses import replace
from typing import Callable

import cv2
import numpy as np

from . import _engine as eng
from .boundary_marks import changed_answer_candidate, reconcile_boundary_marks
from .aruco import detect_aruco_corners
from .bubble_shape import (
    annotate_answer_shapes,
    load_default_params as load_shape_params,
    median_question_spacing,
    question_spacing_anomaly,
)
from .bubble_detector import (
    bubble_area_coverage,
    bubble_fill_score,
    bubble_metrics,
    bubble_metrics_fast,
    bubble_metrics_fast_located,
    build_darkness_map,
    compute_global_threshold,
    header_mark_score,
    ink_emphasis_gray,
    ring_emphasis_gray,
    px_from_norm,
    _metrics_at,
    metrics_batch,
)
from .grid_align import AlignmentField, build_alignment
from .quality_validator import QualityValidator
from .grid_offset import (
    ANSWER_COLUMNS,
    calibrate_ring_radius,
    fit_block_lattice,
    ring_fit_score,
    estimate_column_offsets,
    estimate_column_shear,
    estimate_grid_offset,
    estimate_header_offset,
    estimate_header_zone_offsets,
    estimate_roll_column_offsets,
    offset_for_question,
    residual_column_offsets,
    roll_bottom_rule_rows,
)
from .header_decode import (
    _strip_pick_column,
    decode_labeled_field_mark,
    decode_labeled_field_wide,
    decode_roll_columns_strip,
    header_ink_score,
)
from .confidence import pick_header_single, pick_single, pick_winner, finalize_roll_number
from .constants import (
    FALLBACK_ABS_THRESHOLD,
    MIN_ANSWER_AREA_COVERAGE,
    MIN_ANSWER_AREA_COVERAGE_LOW_RES,
    LOW_RES_INPUT_ERROR,
    LOW_SCAN_CONFIDENCE_ERROR,
    MIN_ROLL_CONFIDENCE,
    MIN_SCAN_CONFIDENCE,
    RING_ANCHOR_PLAUSIBILITY_FLOOR,
    ROLL_NUMBER_REJECT_ERROR,
    WARP_VERIFICATION_ERROR,
)
from .detector import localize_sheet
from .grader import build_success_payload
from .preprocess import enhance_for_bubbles, clarity_boost_bgr, upscale_for_omr
from .quality import evaluate_quality, laplacian_variance
from .template_loader import bubble_radius_px, load_template, read_image_any, template_size
from .yolo_fallback import refine_uncertain_bubbles
from .roll_grid import read_roll_grid, read_labeled_grid


# Re-exports for CLI / tests compatibility
ROLL_NUMBER_REJECT_ERROR = ROLL_NUMBER_REJECT_ERROR
WARP_VERIFICATION_ERROR = WARP_VERIFICATION_ERROR
MIN_SCAN_CONFIDENCE = MIN_SCAN_CONFIDENCE


def edge_padding_fractions(image: np.ndarray, band_fraction: float = 0.03) -> dict[str, float]:
    """Fraction of near-black pixels along each warped page edge.

    Perspective warps pad source content that was outside a cropped photo with
    black.  Measure only the middle 80% of each edge so legitimate dark corner
    registration marks do not look like missing page content.
    """
    if image is None or image.size == 0:
        return {'top': 1.0, 'right': 1.0, 'bottom': 1.0, 'left': 1.0}
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY) if image.ndim == 3 else image
    h, w = gray.shape[:2]
    bh = max(2, int(round(h * band_fraction)))
    bw = max(2, int(round(w * band_fraction)))
    x0, x1 = int(round(w * 0.10)), int(round(w * 0.90))
    y0, y1 = int(round(h * 0.10)), int(round(h * 0.90))
    bands = {
        'top': gray[:bh, x0:x1],
        'right': gray[y0:y1, w - bw:],
        'bottom': gray[h - bh:, x0:x1],
        'left': gray[y0:y1, :bw],
    }
    return {
        name: float(np.mean(band < 8)) if band.size else 1.0
        for name, band in bands.items()
    }


def quick_check(image_path, template_path, save_corrected_path=None, persist_crop=True):
    """Live auto-capture poll — camera path only (delegates to _engine)."""
    return eng.quick_check(
        image_path,
        template_path,
        save_corrected_path=save_corrected_path,
        persist_crop=persist_crop,
    )


_ROTATIONS = (
    (None, 'none'),
    (cv2.ROTATE_90_CLOCKWISE, '90cw'),
    (cv2.ROTATE_180, '180'),
    (cv2.ROTATE_90_COUNTERCLOCKWISE, '90ccw'),
)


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
    median_offset = float(diag.get('medianOffset') or 0.0)
    anchors = max(int(diag.get('anchors') or 0), 1)
    ratio = inliers / anchors
    if residual > 4.5 or inliers < 25:
        return False
    # After the page has already been perspective-corrected, a genuine
    # residual grid adjustment is small. The answer bubbles are about 55 px
    # apart in the canonical template; accepting a ~one-option displacement
    # lets the repetitive ring grid produce an apparently excellent fit while
    # mapping B->A, D->C, etc. Reject before the dense-inlier shortcuts below
    # can bless that catastrophic neighbouring-option alias. The fallback
    # column alignment is deliberately bounded below half an option pitch.
    if median_offset > 30.0:
        return False
    field_n = int(diag.get('fieldAnchors') or inliers)
    if field_n < 30 and ratio < 0.35:
        if median_offset > 12.0 and ratio < 0.25:
            return False
    if ratio >= 0.50 and inliers >= 80:
        return True
    if inliers >= 30 and residual <= 2.5 and ratio >= 0.20:
        return True
    if inliers >= 40 and residual <= 3.5 and ratio >= 0.25:
        return True
    return False


def _ring_verdict(loc, template) -> tuple[bool, int]:
    # Ink plane, NOT the green plane: the pink digits printed inside roll
    # bubbles turn dark in the green plane and poison ring anchors.
    gray = ink_emphasis_gray(loc['warped'])
    _, diag = build_alignment(gray, template)
    return _align_trusted(diag), int(diag.get('inliers') or 0)


def _localize_best_orientation(img, template):
    """
    Pick the (rotation, localization path) whose warp agrees with the printed
    bubble grid.

    The legacy corner-locked warp is used whenever ring alignment trusts it —
    exactly the pre-existing behavior for every photo that already worked.
    The SIFT feature warp only rescues photos the legacy cascade genuinely
    fails on (busy backgrounds, heavy folds, sideways captures).

    SIFT used to be tried only on the first (rot=None) candidate, on the
    theory that "SIFT is rotation-invariant, so one attempt covers all
    rotations." That's true for finding correspondences, but not for what
    this function actually needs: the RING-VALIDATED WARP QUALITY at each
    candidate still differs by rotation, because the similarity/homography
    model SIFT fits and the corner ordering downstream both depend on the
    orientation it was handed. Verified on a real low-quality capture
    (debug-report/review-1786193910780): legacy corner-detection on the
    correct orientation scored only 34 ring-inliers (not trusted), while
    SIFT features on that SAME orientation — never reached before, because
    it was rotation index 2 of 4 and SIFT was gated to index 0 only —
    scored 50 and produced a dramatically more accurate scan (70 vs 30
    answers, 0.90 vs 0.51 confidence).

    Fix, cost-bounded: legacy's own (untrusted) score still reliably points
    at the right rotation directionally even when too weak to trust outright
    (34 for the correct one vs 29/0/0 for the other three, in that same
    case) — so after the legacy pass, SIFT gets exactly ONE extra try, on
    whichever rotation legacy scored highest, plus the pre-existing SIFT-on-
    rot=None try if that wasn't already it. At most 2 extra SIFT calls
    total (often 1, since rot=None is frequently also legacy's best), not
    up to 4 — keeps this well inside the 20s PROCESS_TIMEOUT_MS in
    omrScanService.js. Well-aligned photos still exit at the first
    `trusted` legacy hit exactly as before, no added cost at all.
    """
    best = None
    legacy_best_rot = None
    legacy_best_score = float('-inf')
    for rot, rot_name in _ROTATIONS:
        cand = img if rot is None else cv2.rotate(img, rot)
        loc = localize_sheet(cand, template, mode='legacy')
        if loc.get('ok'):
            trusted, score = _ring_verdict(loc, template)
        else:
            trusted, score = False, -1
        if best is None or score > best[2]:
            best = (loc, rot_name, score)
        if score > legacy_best_score:
            legacy_best_score, legacy_best_rot = score, (rot, rot_name)
        # A sparse repeated-grid match can be upside down (the supplied
        # sideways photo 00000002 matched 32 wrong-orientation anchors).
        # Only short-circuit on a dense match; otherwise compare rotations.
        if trusted and score >= 100:
            return best

    def _try_features(rot, rot_name):
        cand = img if rot is None else cv2.rotate(img, rot)
        feat_loc = localize_sheet(cand, template, mode='features')
        if not feat_loc.get('ok'):
            return None
        feat_trusted, feat_score = _ring_verdict(feat_loc, template)
        feat_label = 'features' if rot_name == 'none' else f'features+{rot_name}'
        return feat_loc, feat_label, feat_score, feat_trusted

    candidates = [(None, 'none')]
    if legacy_best_rot is not None and legacy_best_rot[1] != 'none':
        candidates.append(legacy_best_rot)
    for rot, rot_name in candidates:
        result = _try_features(rot, rot_name)
        if result is None:
            continue
        feat_loc, feat_label, feat_score, feat_trusted = result
        if feat_score > best[2]:
            best = (feat_loc, feat_label, feat_score)
        if feat_trusted:
            break
    return best


def scan(
    image_path,
    template_path,
    save_corrected_path=None,
    expected_roll_length=None,
    roll_alignment='left',
    expected_total_questions=None,
    debug_hook: Callable[[dict], None] | None = None,
    header_debug_hook: Callable[[dict], None] | None = None,
    strict_quality: bool = False,
    progress_hook=None,
):
    """
    debug_hook: optional callback invoked with the question-scoped internals
    (warped image, gray plane, radius_px, question_centers, question_metrics,
    decisions) right before the result payload is assembled. Used by
    scripts/omr/debug_scan.py to render per-bubble debug overlays without
    duplicating scan()'s pipeline. Never receives header/roll/program/testName
    data. No-op by default — every existing caller is unaffected.

    header_debug_hook: separate, explicitly opt-in callback carrying
    roll/program/testName sample points + scores, kept structurally apart
    from debug_hook above (same reasoning as its docstring: question-scoped
    debug tooling must never accidentally start receiving roll-number data).
    Only wired by scripts/omr/debug_scan.py's --header-debug flag. No-op by
    default.
    """
    if not os.path.exists(image_path):
        print(f'[omr-debug] FAILURE_REASON=image-not-found path={image_path}', file=sys.stderr, flush=True)
        return {'ok': False, 'error': f'Image not found: {image_path}'}

    progress = progress_hook or (lambda percent, stage: None)
    progress(15, 'Loading image and template')
    # OpenCV RANSAC consumes process RNG state. Reset per image so a warm
    # worker's previous scans cannot change this photo's fitted geometry.
    cv2.setRNGSeed(0)
    template = load_template(template_path)
    try:
        expected_total_questions = int(expected_total_questions) if expected_total_questions else None
    except (TypeError, ValueError):
        expected_total_questions = None
    questions_to_scan = [
        q for q in (template.get('questions') or [])
        if expected_total_questions is None or int(q.get('number') or 0) <= expected_total_questions
    ]
    try:
        expected_roll_length = int(expected_roll_length) if expected_roll_length is not None else None
    except (TypeError, ValueError):
        expected_roll_length = None
    max_roll_length = len(template.get('rollNumber') or [])
    if expected_roll_length is not None and not (2 <= expected_roll_length <= max_roll_length):
        expected_roll_length = None
    roll_alignment = 'right' if str(roll_alignment).lower() == 'right' else 'left'
    img = read_image_any(image_path)
    if img is None:
        print(f'[omr-debug] FAILURE_REASON=could-not-read-image path={image_path}', file=sys.stderr, flush=True)
        return {'ok': False, 'error': f'Could not read image: {image_path}'}

    # Soft note only — do NOT hard-reject low-res inputs. In-app Expo stills
    # and many gallery uploads are ~1200–2000px; rejecting them broke scan/upload
    # and left teachers with blank answer grids after a "successful" save.
    try:
        _h0, _w0 = int(img.shape[0]), int(img.shape[1])
        _le0 = max(_h0, _w0)
    except Exception:
        _h0, _w0, _le0 = 0, 0, 0
    progress(20, 'Image loaded; normalizing perspective')
    original_input_height = _h0
    original_input_width = _w0
    # Even under strict_quality, process low-res phone stills with a warning.
    # A hard floor of 1600px rejected otherwise-usable Expo captures.
    if _le0 and _le0 < 900:
        return {'ok': False, 'status': 'too-far',
                'error': 'Image resolution is too low. Capture closer or import the original full-resolution image.'}
    low_res_input = 0 < _le0 < 2200
    if low_res_input:
        print(
            f'[omr-debug] WARN low-res-input dims={_w0}x{_h0} longEdge={_le0} (processing anyway)',
            file=sys.stderr,
            flush=True,
        )
        img, up_scale = upscale_for_omr(img, target_long_edge=2800)
        if up_scale > 1.05:
            _h0, _w0 = int(img.shape[0]), int(img.shape[1])
            print(
                f'[omr-debug] UPSCALE applied scale={up_scale:.2f} -> dims={_w0}x{_h0}',
                file=sys.stderr,
                flush=True,
            )

    # Pure diagnostic — does not affect recognition. Hashes the exact bytes
    # scan() reads from disk so this can be diff'd against camera_pipeline's
    # '[omr-trace] 05_image_sent_to_omr' hash: if they match, the file the
    # OMR engine reads is provably identical to the file the camera pipeline
    # wrote — not a re-encode, not a substitution, not the raw camera frame.
    try:
        import hashlib as _hashlib
        with open(image_path, 'rb') as _f:
            _bytes = _f.read()
        _h, _w = img.shape[:2]
        print(
            f'[omr-trace] scan() input file={image_path} dims={_w}x{_h} '
            f'sha256={_hashlib.sha256(_bytes).hexdigest()} bytes={len(_bytes)}',
            file=sys.stderr,
        )
    except Exception:
        pass

    template_w, template_h = template_size(template)
    canonical_input = (
        int(img.shape[1]) == int(template_w)
        and int(img.shape[0]) == int(template_h)
    )
    if canonical_input:
        # The CLI and manual-corner path can receive an image already warped
        # to the exact calibrated canvas. Running document localization again
        # crops the outer border a second time and shifts every answer sample.
        loc = {
            'ok': True,
            'warped': img.copy(),
            'aligned': True,
            'method': 'canonical-input',
            'warpLock': 1.0,
            'softCornerFallback': False,
        }
        rot_name, orient_score = 'none', 0
    else:
        loc, rot_name, orient_score = _localize_best_orientation(img, template)
    if not loc.get('ok'):
        print(
            f"[omr-debug] FAILURE_REASON=localization-failed error={loc.get('error') or WARP_VERIFICATION_ERROR} "
            f"missingCorners={loc.get('missingCorners') or []} method={loc.get('method')}",
            file=sys.stderr,
            flush=True,
        )
        return {
            'ok': False,
            'error': loc.get('error') or WARP_VERIFICATION_ERROR,
            'missingCorners': loc.get('missingCorners') or [],
            'localizationMethod': loc.get('method'),
            'aruco': loc.get('aruco'),
        }

    warped = loc['warped']
    weak_align_warning = None
    if strict_quality:
        # Gate the unenhanced, rectified sheet. Enhancement must never turn
        # an unreadable capture into apparently confident answers.
        quality = QualityValidator().validate_full(
            cv2.resize(warped, (707, 1000), interpolation=cv2.INTER_AREA),
            alignment_confidence=float(loc.get('warpLock') or 0),
            all_corners_found=not bool(loc.get('missingCorners')),
        )
        if not quality.ok:
            return {'ok': False, 'status': quality.status, 'error': quality.message}
        _, evidence = build_alignment(ink_emphasis_gray(warped), template)
        inl = int(evidence.get('inliers') or 0)
        prog_anchors = int(evidence.get('programFieldAnchors') or 0)
        # Balance: allow slightly soft phone locks, but do not decode garbage
        # warps — that is what made answer accuracy look “not perfect”.
        if inl < 28 or (inl < 40 and prog_anchors < 1):
            return {
                'ok': False,
                'status': 'low-quality',
                'error': (
                    'Sheet alignment is too weak for accurate reading. Move closer so the full page '
                    'fills the frame, keep it flat, and show all 4 black corner squares.'
                ),
            }
        if inl < 40 or prog_anchors < 2:
            weak_align_warning = f'weak-align-lock:inliers={inl}:programFieldAnchors={prog_anchors}'
            print(
                f'[omr-debug] WARN {weak_align_warning} (continuing decode)',
                file=sys.stderr,
                flush=True,
            )
    geometry_source = warped.copy()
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
    if weak_align_warning:
        warnings_early.append(weak_align_warning)
    warnings_early.append(f'warp-lock:{warp_lock:.2f}')
    if rot_name != 'none':
        warnings_early.append(f'auto-rotated:{rot_name}:inliers={orient_score}')

    # Never decode black perspective padding as bubbles.  It means the source
    # photo did not contain the complete page; returning guessed blanks/marks is
    # worse than asking for a retake.  The 90% threshold tolerates ordinary
    # shadows, black registration squares and dark desk slivers while catching
    # a genuinely absent edge.
    padding = edge_padding_fractions(warped)
    missing_edges = [name for name, frac in padding.items() if frac >= 0.90]
    if missing_edges:
        diagnostics = ','.join(f'{name}={padding[name]:.2f}' for name in missing_edges)
        print(
            f'[omr-debug] FAILURE_REASON=cropped-page-black-padding {diagnostics}',
            file=sys.stderr,
            flush=True,
        )
        return {
            'ok': False,
            'status': 'partial-corners',
            'error': (
                'Sheet is cropped. Retake with the complete page and all four edges visible; '
                'do not cut off the answer columns or bottom rows.'
            ),
            'missingEdges': missing_edges,
            'warnings': warnings_early + [f'cropped-page-padding:{diagnostics}'],
            'aligned': aligned,
            'localizationMethod': method,
            'warpLock': round(warp_lock, 3),
            'cornersVerified': False,
            'correctedImageSaved': False,
        }

    # ARCHITECTURE NOTE: this is the earliest point a "corrected image" could
    # be returned to a caller, but it is NOT yet a verified warp — the
    # content-plausibility check below (ring-anchor evidence, ~line 355) can
    # still reject this exact warp as a false corner lock, and that check
    # itself depends on bubble-grid template knowledge. There is no clean
    # geometry-only seam between "perspective correction" and "OMR reading"
    # in this function; splitting them into two callable stages means
    # threading warped/gray/align_field/warnings state across two calls. Not
    # done — see mobile/src/components/omr/scanner/OmrProcessor.ts for the
    # client-side compensation (delay commit, not delay decode).
    if save_corrected_path:
        try:
            os.makedirs(os.path.dirname(save_corrected_path) or '.', exist_ok=True)
            cv2.imwrite(save_corrected_path, warped, [cv2.IMWRITE_JPEG_QUALITY, 95])
        except Exception:
            pass

    # Header (roll/program/test) must use near-raw ink — CLAHE/enhance raises
    # empty-bubble darkness and invents false digits (e.g. short roll → 45_8).
    # Clarity boost also shifts dense roll-grid strip peaks (measured: roll 42→51).
    header_gray = ink_emphasis_gray(warped)
    # Clarity boost on the warped page (phone noise / soft focus) before
    # bubble sampling — stronger for low-res in-app stills.
    warped = clarity_boost_bgr(warped, strong=low_res_input)
    progress(40, 'Perspective normalized; aligning OMR regions')
    enhanced = enhance_for_bubbles(warped, compute_diagnostics=False)
    # Prefer blue-ink emphasis plane for pen marks on cool-lit paper.
    ink_gray = ink_emphasis_gray(warped)
    gray = ink_gray
    mild = enhanced.get('gray')
    if mild is not None:
        gray = np.minimum(gray, mild)
    quality_gray = enhanced.get('enhancedGray')
    if quality_gray is None:
        quality_gray = gray
    W, H = template_size(template)
    radius_px = bubble_radius_px(template)

    # Near-black / finger-over-lens — warn only. Hard-reject here became the
    # generic mobile "Scan quality is too low" banner on usable sheets.
    warped_mean = float(np.mean(gray))
    if warped_mean < 55:
        warnings_early.append(f'too-dark-capture:warped-mean={warped_mean:.1f}')
        print(
            f'[omr-debug] WARN too-dark warpedMean={warped_mean:.1f} (processing anyway)',
            file=sys.stderr,
            flush=True,
        )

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

    # Soft quality note only — never hard-reject here. Phone captures often
    # score <40 on glare/shadow while bubbles are still readable; rejecting
    # them shows up in the app as a useless "Scan quality is too low" banner.
    if q_reject and qscore < 40:
        warnings.append(f'quality-soft:{q_reject}')
        print(
            f'[omr-debug] WARN quality-soft qualityReason={q_reject} qualityScore={qscore:.1f} '
            f'blurVariance={blur_var:.1f} (processing anyway)',
            file=sys.stderr,
            flush=True,
        )

    # Primary alignment: snap every sample point to the printed bubble rings.
    # Works on blank sheets and corrects drift that varies across the page
    # (folds, soft warps) which a single global offset cannot.
    canonical_fit = None
    if canonical_input:
        # NEW-OMR-04: a template-sized image (e.g. a saved corrected sheet or a
        # scanner-app crop) is not always pixel-exact; snapping to the printed
        # rings is cheap and fixes it. Assume a perfect fit only if that fails.
        canonical_fit, canonical_diag = build_alignment(gray, template)
        if canonical_fit is None or not _align_trusted(canonical_diag):
            canonical_fit = None
    if canonical_fit is not None:
        align_field, align_diag = canonical_fit, canonical_diag
        align_trusted = True
        ring_anchor_evidence = int(align_diag.get('anchors') or 0)
        warnings.append('canonical-input:ring-aligned')
    elif canonical_input:
        align_field = AlignmentField(None, np.empty((0, 2)), np.empty((0, 2)), 440)
        align_diag = {
            'anchors': 440,
            'inliers': 440,
            'medianResidual': 0.0,
            'rollAnchors': 100,
            'rollFieldAnchors': 100,
            'programAnchors': 13,
            'programFieldAnchors': 13,
        }
        align_trusted = True
        ring_anchor_evidence = 440
        warnings.append('canonical-input:no-second-localization')
    else:
        align_field, align_diag = build_alignment(gray, template)
        align_trusted = False
        ring_anchor_evidence = int(align_diag.get('anchors') or 0)
    if canonical_input:
        pass
    elif align_field is not None and _align_trusted(align_diag):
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
        ring_anchor_evidence = max(ring_anchor_evidence, int(retry_diag.get('anchors') or 0))
        if retry_field is not None and _align_trusted(retry_diag):
            align_field, align_diag = retry_field, retry_diag
            align_trusted = True
            warnings.append(
                f"ring-align-retry:anchors={align_diag['anchors']}"
                f":inliers={align_diag['inliers']}:res={align_diag['medianResidual']}"
            )
        else:
            # Pure-pink printed rings are INVISIBLE in the red-emphasis ink
            # plane (pink = full red) — digital renders / bright prints find
            # zero anchors there. The green plane sees pink; use it only as a
            # last resort and only when the strict trust gate passes, because
            # the pink digit glyphs inside roll bubbles also darken in green.
            green_field, green_diag = build_alignment(ring_emphasis_gray(warped), template)
            ring_anchor_evidence = max(ring_anchor_evidence, int(green_diag.get('anchors') or 0))
            if green_field is not None and _align_trusted(green_diag):
                align_field, align_diag = green_field, green_diag
                align_trusted = True
                warnings.append(
                    f"ring-align-green:anchors={align_diag['anchors']}"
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

    # Content-plausibility floor: a warp that is genuinely the sheet has
    # HUNDREDS of printed bubble rings to match against, regardless of how
    # the student filled it in (rings are print geometry, not ink). Near-zero
    # ring anchors after three attempts (tight/wide/green-plane) means the
    # "verified" corners were a false lock on background clutter (e.g. a
    # keyboard's keys mimicking small registration squares) rather than the
    # actual sheet — reject cleanly instead of feeding fallback bubble-reads
    # essentially random pixels. ArUco locks and near-perfect warpLock are
    # exempted: those are independent, stronger geometric signals that can
    # legitimately coexist with a ring match washed out by blur/glare.
    #
    # Soften for distant phone stills: a decent warpLock with document corners
    # is enough to attempt decode — ring match often fails when the sheet is
    # small in frame even though bubbles are still readable after upscale.
    weak_ring_evidence = (
        not align_trusted
        and ring_anchor_evidence < RING_ANCHOR_PLAUSIBILITY_FLOOR
        and warp_lock < 0.97
        and not method.startswith('aruco')
    )
    if weak_ring_evidence and warp_lock >= 0.55 and aligned:
        warnings.append(
            f'ring-anchor-soft:{ring_anchor_evidence}:warp={warp_lock:.2f}:continuing'
        )
        print(
            f'[omr-debug] WARN ring-anchor-soft evidence={ring_anchor_evidence} '
            f'floor={RING_ANCHOR_PLAUSIBILITY_FLOOR} warpLock={warp_lock:.3f} (processing anyway)',
            file=sys.stderr,
            flush=True,
        )
        weak_ring_evidence = False
    if weak_ring_evidence:
        print(
            f'[omr-debug] FAILURE_REASON=warp-verification-failed ringAnchorEvidence={ring_anchor_evidence} '
            f'floor={RING_ANCHOR_PLAUSIBILITY_FLOOR} warpLock={warp_lock:.3f} alignTrusted={align_trusted} '
            f'method={method}',
            file=sys.stderr,
            flush=True,
        )
        return {
            'ok': False,
            'status': 'partial-corners',
            'error': WARP_VERIFICATION_ERROR,
            'warnings': warnings + [
                'rejected-no-bubble-grid-evidence',
                f'ring-anchor-evidence={ring_anchor_evidence}',
            ],
            'localizationMethod': method,
            'warpLock': round(warp_lock, 3),
            'qualityScore': round(qscore, 1),
            'blurVariance': round(blur_var, 1),
            'correctedImageSaved': bool(save_corrected_path) and os.path.exists(save_corrected_path or ''),
        }

    # A page-level ring fit can be well-supported overall (answer grid is
    # dense and reliable) while having almost no direct ring evidence inside
    # the roll-number block itself — a small, spatially separate 10x10 grid
    # off to the side. Extrapolating the homography that far is unsafe: it
    # can land every roll sample point off-center by more than a search
    # radius, reading the whole roll as unmarked even on a clearly filled
    # sheet. The raw (un-warped) template position is usually still close —
    # the roll block just isn't part of what the homography was actually
    # fit against — so fall back to it, and let the existing gap/10-digit
    # rescue passes below (which already search wider once there's other
    # confident evidence on the sheet) pick up any residual per-photo drift.
    ROLL_ANCHOR_MIN = 15
    ROLL_FIELD_ANCHOR_MIN = 12
    roll_use_zone_offset = False
    off_x = off_y = roll_hdr_x = roll_hdr_y = pt_hdr_x = pt_hdr_y = 0
    column_offsets: dict = {}
    roll_column_offsets: dict = {}
    zone_aligned = False
    if align_field is not None:
        raw_roll_anchors = int(align_diag.get('rollAnchors') or 0)
        # `rollAnchors` counts every ring-shaped match detect_ring_anchors found
        # near a roll bubble — on a dense, repetitive 10-row grid a chunk of
        # those can land on the WRONG row (see grid_align.py's own periodic-
        # pattern warning) yet still count toward this raw total.
        # `rollFieldAnchors` counts only the ones that are actually consistent
        # with the homography ultimately fitted — the real test of whether
        # align_field.map_point() can be trusted inside the roll block. A
        # homography built mostly from anchors elsewhere on the page can be
        # an excellent *global* fit while still being wrong there by a full
        # row pitch; that failure mode has a high raw rollAnchors count with
        # almost none of them surviving the fit, which the old rollAnchors-
        # only check let straight through.
        fitted_roll_anchors = int(align_diag.get('rollFieldAnchors') or 0)
        if raw_roll_anchors < ROLL_ANCHOR_MIN or fitted_roll_anchors < ROLL_FIELD_ANCHOR_MIN:
            roll_use_zone_offset = True
            warnings.append(
                f"ring-align-roll-sparse:rollAnchors={raw_roll_anchors}"
                f":rollFieldAnchors={fitted_roll_anchors}"
            )

    # Same class of bug as the roll check above, applied to the program/
    # testName cluster: a homography fit almost entirely from the dense
    # answer grid can be an excellent *global* fit while having near-zero
    # real evidence near this small, spatially isolated 13-point block —
    # trusting map_point() there anyway silently extrapolates whatever local
    # drift (fold, soft warp) the answer grid doesn't share. That failure
    # mode is exactly what scanner.py's own history records (see the
    # program-test-offset note below): drift there measured ~20-25px while
    # the rest of the page fit cleanly. Absolute counts, not a percentage of
    # the roll grid's 100 points — this zone only has 13 to begin with.
    PROGRAM_ANCHOR_MIN = 4
    PROGRAM_FIELD_ANCHOR_MIN = 3
    program_use_zone_offset = False
    if align_field is not None:
        raw_program_anchors = int(align_diag.get('programAnchors') or 0)
        fitted_program_anchors = int(align_diag.get('programFieldAnchors') or 0)
        if raw_program_anchors < PROGRAM_ANCHOR_MIN or fitted_program_anchors < PROGRAM_FIELD_ANCHOR_MIN:
            program_use_zone_offset = True
            warnings.append(
                f"ring-align-program-sparse:programAnchors={raw_program_anchors}"
                f":programFieldAnchors={fitted_program_anchors}"
            )
    column_shear: dict = {}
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

            # A single flat offset per zone still assumes the residual warp
            # is a pure translation — a small rotation/shear (common on a
            # hand-held phone photo) shows up as one column drifting further
            # from its offset-corrected position the further down the page
            # it is, while the others stay roughly flat. Try a per-row
            # linear model for each zone that got a flat offset; only
            # replaces it when the finer-grained fit is itself confident
            # (see estimate_column_shear's own guards) — otherwise the flat
            # offset already computed above is untouched.
            for zone in list(column_offsets.keys()):
                shear = estimate_column_shear(gray, template, zone, search=28)
                if shear is not None:
                    (ax, bx, ay, by_), n_bands = shear
                    column_shear[zone] = (ax, bx, ay, by_)
                    warnings.append(
                        f'column-shear:{zone[0]}-{zone[1]}:'
                        f'dx(y)={ax:.1f}+{bx:.4f}y:dy(y)={ay:.1f}+{by_:.4f}y:bands={n_bands}'
                    )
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
                # NOTE: tried borrowing the roll zone's offset here on the
                # theory that same-header-band implies same local drift.
                # Verified WRONG against a real sheet (debug-report review-
                # 1786188171137): roll's offset was only (-6,-1) — nowhere
                # near the ~20-25px gap actually visible between the Program
                # circle markers and the true ink (confirmed via
                # 05_header_overlay.jpg) — and applying it flipped the
                # result from honest "not detected" to a confident WRONG
                # label (snapped onto an unrelated print mark). Reverted:
                # per-request policy is never trade detection-count for
                # accuracy. See scripts/omr/debug_scan.py for the tooling to
                # re-investigate a real per-zone search-radius fix.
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
    elif roll_use_zone_offset or program_use_zone_offset:
        # align_field exists and is trusted for the page overall, but proved
        # unreliable specifically inside the roll and/or program/testName
        # block (see the field-anchor checks above) — get the affected
        # zone(s) their own independent offset instead of falling through to
        # align_field.map_point()'s untested extrapolation there. Each zone
        # is handled independently (matches estimate_header_zone_offsets'
        # own reasoning): a fold can hit one block and not the other.
        if warp_lock >= 0.40 and not soft_fallback:
            zone_offsets = estimate_header_zone_offsets(header_gray, template, search=24)
            if roll_use_zone_offset:
                roll_hdr_x, roll_hdr_y, n_roll = zone_offsets.get('roll', (0, 0, 0))
                if n_roll >= 4 and (roll_hdr_x or roll_hdr_y):
                    warnings.append(f'roll-offset:{roll_hdr_x},{roll_hdr_y}:n={n_roll}')
                else:
                    roll_hdr_x, roll_hdr_y = 0, 0
                roll_column_offsets = estimate_roll_column_offsets(header_gray, template, search=15)
                if roll_column_offsets:
                    col_parts = ','.join(
                        f"{p}:{dx},{dy}" for p, (dx, dy) in sorted(roll_column_offsets.items())
                    )
                    warnings.append(f'roll-column-offset:{col_parts}')
            if program_use_zone_offset:
                pt_hdr_x, pt_hdr_y, n_pt = zone_offsets.get('programTest', (0, 0, 0))
                if n_pt >= 3 and (pt_hdr_x or pt_hdr_y):
                    warnings.append(f'program-test-offset:{pt_hdr_x},{pt_hdr_y}:n={n_pt}')
                else:
                    # No confident pen-mark evidence to derive a correction —
                    # same fallback as the align_field-is-None path: leave the
                    # offset at zero and let px_header return the raw,
                    # un-warped template position (closer than a wrong
                    # extrapolation), with the existing raw-fallback rescue
                    # below as a final backstop.
                    pt_hdr_x, pt_hdr_y = 0, 0
        else:
            warnings.append('zone-offset-skipped:weak-warp-lock-or-soft-fallback')

    # Locate the roll block as a whole. It is a 10x10 lattice of printed rings,
    # which brings two problems the answer grid also has, in sharper form.
    #
    # It is periodic, so a placement one digit-row out still sits squarely on
    # rings and correlates just as well — and the reader then returns a
    # real-looking roll belonging to a different student. That rules out
    # searching each column on its own (which is what produced per-column
    # offsets like 0:+12,-12 ... 7:-14,+16 ... 9:-18,-9 on real photos: noise,
    # with every column free to pick a different alias). It is one printed table
    # on one piece of paper, so it moves as one, anchored on the rows just
    # outside it, which must read as blank paper.
    #
    # And it can be the wrong SIZE, not just in the wrong place — a page
    # transform can fit the answer grid well and still get the header's scale
    # wrong. No shift rescues that, so the grid's spacing is refitted too, and
    # the two placements are scored against each other rather than one being
    # preferred by default.
    roll_residual = (0, 0)
    # Per-bubble corrected positions from the lattice fit, keyed by the bubble's
    # template coordinates. Non-empty means the roll block was located by
    # refitting the grid itself, and every other roll offset is superseded.
    roll_grid_fix: dict[tuple[float, float], tuple[int, int]] = {}
    roll_locked = False
    # The roll grid's cells are far shorter than the answer grid's (~35px vs
    # ~56px on the canonical sheet), so its printed rings are smaller too.
    # Measuring them with the answer bubble's radius puts the "local paper
    # background" annulus across the neighbouring digit's ring, which flattens
    # local contrast and is a large part of why a clearly filled roll column
    # comes back unmarked.
    roll_radius_px = radius_px
    # Do not refit the entire repeated 10x10 lattice when the assessment uses
    # only a short roll number.  With two right-aligned columns the unused
    # columns contribute almost exclusively printed rings/borders, so the
    # lattice can lock one row low and turn a clear `50` into a confident
    # `90`.  The page/header transform already places the configured columns;
    # the bounded per-bubble search below is the safer measurement here.
    short_configured_roll = bool(expected_roll_length and expected_roll_length <= 4)
    if short_configured_roll:
        # Roll rings on this form are roughly half the answer-bubble radius.
        # Keep that correct photometric footprint even though the unsafe full
        # lattice refit is intentionally skipped below.
        roll_radius_px = max(4.0, radius_px * 0.48)
    if warp_lock >= 0.40 and not soft_fallback and not short_configured_roll:
        def _roll_place(x, y):
            if align_field is not None and not roll_use_zone_offset:
                return align_field.map_point(x, y)
            return x + roll_hdr_x, y + roll_hdr_y

        positions_sorted = sorted(template.get('rollNumber') or [], key=lambda p: p['position'])
        digit_rows = sorted({int(o['digit']) for p in positions_sorted for o in p['options']})
        if len(positions_sorted) >= 3 and len(digit_rows) >= 4:
            # (digit row, roll column) lattice of currently-placed centres.
            norm_of = {}
            grid = np.zeros((len(digit_rows), len(positions_sorted), 2), np.float64)
            for ci, pos in enumerate(positions_sorted):
                for opt in pos['options']:
                    rj = digit_rows.index(int(opt['digit']))
                    grid[rj, ci] = _roll_place(*px_from_norm(opt['x'], opt['y'], W, H))
                    norm_of[(rj, ci)] = (round(float(opt['x']), 6), round(float(opt['y']), 6))

            row_pitch = float(np.median(np.diff(grid[:, :, 1].mean(axis=1))))
            col_pitch = float(np.median(np.diff(grid[:, :, 0].mean(axis=0))))
            answer_rows = sorted(
                float(np.mean([o['y'] for o in q['options']]) * H)
                for q in (template.get('questions') or [])[:25]
            )
            answer_pitch = (
                float(np.median(np.diff(answer_rows))) if len(answer_rows) > 1 else row_pitch
            )
            # A bubble is sized to its cell, so the ratio of the two grids' cell
            # heights gives the starting guess; the sweep lets the printed
            # artwork have the final say.
            geometric = max(4.0, radius_px * row_pitch / max(answer_pitch, 1.0))
            flat = [(int(x), int(y)) for x, y in grid.reshape(-1, 2)]
            candidate_radii = [round(geometric * f, 1) for f in (0.75, 0.9, 1.0, 1.1, 1.25, 1.45)]

            # Measuring the ring size and placing the grid each need the other to
            # be roughly right: a radius swept over badly-placed points matches
            # nothing and returns the smallest candidate, and that wrong radius
            # then stops the grid from being placed. Break the circle by fitting
            # once at the geometric estimate, measuring the radius where the
            # rings actually are, and only then doing the work that counts.
            roll_radius_px = geometric
            probe = fit_block_lattice(header_gray, grid, geometric)
            probe_points = (
                [(int(x), int(y)) for x, y in probe[0].reshape(-1, 2)] if probe else flat
            )
            roll_radius_px, radius_score = calibrate_ring_radius(
                header_gray, probe_points, candidate_radii, search=6 if probe else 20,
            )
            warnings.append(
                f'roll-ring-radius:{roll_radius_px:.1f}(answer={radius_px:.1f})'
                f':score={radius_score:.3f}'
            )

            if row_pitch > 4 and col_pitch > 4:
                # Two independent ways to place the block, scored on the same
                # yardstick and compared, rather than one tried and the other
                # used only if it declines. Refitting the lattice is the only
                # thing that can fix a block whose PITCH disagrees with the
                # template (measured: ten fitted roll rows spanning eight
                # printed ones, so the last two digits were never sampled and
                # six shaded columns read blank), but it needs the fit to
                # converge; a rigid shift always produces an answer but cannot
                # correct spacing. Neither dominates, so measure both.
                candidates = []

                # Refit from where the probe left it, not from scratch: the
                # probe has already taken most of the pitch error out, and a
                # search that starts from the stretched lattice converges where
                # one restarted from the template's spacing does not.
                fitted = fit_block_lattice(
                    header_gray,
                    probe[0].astype(np.float64) if probe is not None else grid,
                    roll_radius_px,
                )
                if fitted is not None:
                    placed = [(int(x), int(y)) for x, y in fitted[0].reshape(-1, 2)]
                    score = ring_fit_score(header_gray, placed, roll_radius_px)
                    if score is not None:
                        candidates.append(('lattice', score, fitted))

                first, last = grid[0], grid[-1]
                found = residual_column_offsets(
                    header_gray,
                    {(0, 0): {
                        'inside': flat,
                        'guardRows': [
                            [(int(x), int(round(y - k * row_pitch))) for x, y in first]
                            for k in (1, 2)
                        ] + [
                            [(int(x), int(round(y + k * row_pitch))) for x, y in last]
                            for k in (1, 2)
                        ],
                        'pitch': row_pitch,
                        'optionPitch': col_pitch,
                    }},
                    roll_radius_px,
                ).get((0, 0))
                if found:
                    shifted = [(x + found[0], y + found[1]) for x, y in flat]
                    score = ring_fit_score(header_gray, shifted, roll_radius_px)
                    if score is not None:
                        candidates.append(('shift', score, found))

                here = ring_fit_score(header_gray, flat, roll_radius_px)
                if candidates:
                    kind, score, payload = max(candidates, key=lambda c: c[1])
                    # Only move the block if moving it demonstrably helps.
                    if score >= 0.25 and (here is None or score > here + 0.02):
                        roll_locked = True
                        roll_column_offsets = {}
                        if kind == 'lattice':
                            for (rj, ci), key in norm_of.items():
                                roll_grid_fix[key] = (
                                    int(payload[0][rj, ci, 0]), int(payload[0][rj, ci, 1])
                                )
                            warnings.append(
                                'roll-lattice:d=({dx},{dy}):pitch={rowPitch}x{colPitch}'
                                '(was {rowPitchWas}x{colPitchWas})'.format(**payload[1])
                                + f':ring={score:.3f}'
                            )
                        else:
                            roll_residual = (payload[0], payload[1])
                            warnings.append(
                                f'roll-block-shift:{payload[0]},{payload[1]}'
                                f':ring={here if here is not None else -1:.3f}->{score:.3f}'
                            )

    # Same class of bug, one level over: a global homography can fit the page
    # well overall while barely being tested inside one 25-question answer
    # column (fit anchors clustered elsewhere) — trusting it there anyway
    # silently samples a neighboring row.
    def _answer_zone_inputs(place, zones_wanted) -> dict:
        """Ring-search inputs per answer column, for whatever placement `place`
        gives (raw template point, or the homography's mapping of it).

        Each column carries its option centres plus GUARD rows one and two row
        pitches outside the printed block. The guard is what makes a row-sized
        correction safe: a column of rings repeats every row, so ring
        correlation alone has near-equal peaks a whole row apart and will
        happily lock onto the wrong one — reading every answer off the
        neighbouring question. Only the block's own boundary, which must come
        back as blank paper, says which peak is the real one.
        """
        rows_by_zone: dict[tuple[int, int], dict[int, list[tuple[int, int]]]] = {}
        for q in questions_to_scan:
            qn = int(q.get('number') or 0)
            zone = next((z for z in ANSWER_COLUMNS if z[0] <= qn <= z[1]), None)
            if zone is None or zone not in zones_wanted:
                continue
            for opt in q.get('options') or []:
                rows_by_zone.setdefault(zone, {}).setdefault(qn, []).append(
                    place(*px_from_norm(opt['x'], opt['y'], W, H))
                )

        inputs: dict[tuple[int, int], dict] = {}
        for zone, rows in rows_by_zone.items():
            numbers = sorted(rows)
            if len(numbers) < 4:
                continue
            row_y = [float(np.mean([p[1] for p in rows[n]])) for n in numbers]
            pitch = float(np.median(np.diff(row_y)))
            if pitch <= 4:
                continue
            first, last = rows[numbers[0]], rows[numbers[-1]]
            # One entry per row, kept separate: at a one-row alias exactly one
            # of these lands on real rings, and pooling them averages that away.
            guard_rows = [
                [(int(x), int(round(y - k * pitch))) for x, y in first] for k in (1, 2)
            ] + [
                [(int(x), int(round(y + k * pitch))) for x, y in last] for k in (1, 2)
            ]
            opt_pitch = float(np.median([
                np.median(np.diff(sorted(p[0] for p in rows[n])))
                for n in numbers if len(rows[n]) > 1
            ])) if len(rows[numbers[0]]) > 1 else 0.0
            inputs[zone] = {
                'inside': [(int(x), int(y)) for row in rows.values() for x, y in row],
                'guardRows': guard_rows,
                'pitch': pitch,
                'optionPitch': opt_pitch,
            }
        return inputs

    # Verify where the homography actually put each answer column, rather than
    # inferring trustworthiness from how many anchors the column happened to
    # contain. Measured on the labelled real-photo sheets, a column that is a
    # FULL ROW out still scores ~0.42 on ring correlation — because it is sitting
    # squarely on rings, just the wrong row's. Anchor counts and correlation
    # scores are both blind to that; only the block's own boundary is not, which
    # is why the search below is anchored on guard rows rather than gated on a
    # confidence number.
    align_residual: dict[tuple[int, int], tuple[int, int]] = {}
    answer_row_shift_y = 0
    if warp_lock >= 0.40 and not soft_fallback:
        if align_field is not None:
            _row_place = align_field.map_point
        else:
            _row_place = lambda px, py: (px + off_x, py + off_y)

        zone_inputs_row = _answer_zone_inputs(_row_place, set(ANSWER_COLUMNS))
        if zone_inputs_row:
            pooled_inside: list[tuple[int, int]] = []
            row_pitch = 0.0
            for parts in zone_inputs_row.values():
                pooled_inside.extend(parts.get('inside') or [])
                row_pitch = max(row_pitch, float(parts.get('pitch') or 0.0))
            if len(pooled_inside) >= 40 and row_pitch > 4:
                arr = np.asarray(pooled_inside, dtype=np.int32)
                move_rows, gap = roll_bottom_rule_rows(
                    gray, arr[:, 0], arr[:, 1], row_pitch
                )
                if move_rows > 0:
                    answer_row_shift_y = int(round(move_rows * row_pitch))
                    gap_note = f'gap={gap:.2f}' if gap is not None else 'gap=?'
                    warnings.append(
                        f'answer-row-shift:{move_rows}rows:{answer_row_shift_y}px:{gap_note}'
                    )

    if align_field is not None and warp_lock >= 0.40 and not soft_fallback:
        zone_inputs = _answer_zone_inputs(align_field.map_point, set(ANSWER_COLUMNS))
        for zone, (dx, dy, score, here) in sorted(
            residual_column_offsets(gray, zone_inputs, radius_px).items()
        ):
            align_residual[zone] = (dx, dy)
            warnings.append(
                f'answer-zone-residual:{zone[0]}-{zone[1]}:{dx},{dy}:'
                f'ring={here:.3f}->{score:.3f}'
            )

    def px_header(nx, ny, zone: str = 'roll', position: int | None = None):
        if zone == 'roll' and roll_grid_fix:
            placed = roll_grid_fix.get((round(float(nx), 6), round(float(ny), 6)))
            if placed is not None:
                return placed
        x, y = px_from_norm(nx, ny, W, H)
        rdx, rdy = roll_residual if zone == 'roll' else (0, 0)
        if zone == 'programTest':
            return x + pt_hdr_x, y + pt_hdr_y
        if align_field is not None and not (zone == 'roll' and roll_use_zone_offset):
            mx, my = align_field.map_point(x, y)
            return mx + rdx, my + rdy
        if position is not None and position in roll_column_offsets and not short_configured_roll:
            dx, dy = roll_column_offsets[position]
            return x + dx + rdx, y + dy + rdy
        return x + roll_hdr_x + rdx, y + roll_hdr_y + rdy

    def px_questions(nx, ny, qnum=None):
        x, y = px_from_norm(nx, ny, W, H)
        row_shift = answer_row_shift_y
        if align_field is not None:
            # column_offsets only carries entries here when that specific
            # zone was flagged sparse above — everything else still uses the
            # (trusted) page homography.
            if qnum is not None:
                for (a, b), (dx, dy) in column_offsets.items():
                    if a <= int(qnum) <= b:
                        return x + dx, y + dy + row_shift
            mx, my = align_field.map_point(x, y)
            my += row_shift
            if qnum is not None:
                for (a, b), (dx, dy) in align_residual.items():
                    if a <= int(qnum) <= b:
                        return mx + dx, my + dy
            return mx, my
        if qnum is not None and column_offsets:
            for (a, b), (ax, bx, ay, by_) in column_shear.items():
                if a <= int(qnum) <= b:
                    return int(round(x + ax + bx * y)), int(round(y + ay + by_ * y + row_shift))
            dx, dy = offset_for_question(column_offsets, (off_x, off_y), int(qnum))
            return x + dx, y + dy + row_shift
        return x + off_x, y + off_y + row_shift

    def _header_metrics_at(cx, cy, search: int, radius: float | None = None):
        """Shared search-and-score loop for header_metrics variants below.

        `radius` lets the roll grid be measured at its own bubble size — its
        cells are much shorter than the answer grid's, so the answer radius
        spreads the background annulus onto the neighbouring digit's ring.
        """
        radius = radius_px if radius is None else radius
        center = _metrics_at(header_gray, cx, cy, radius)
        # Do not rescue center dots.  Roll/program/test fields previously
        # boosted the darkest 20% of a bubble, so a deliberate dot or dust
        # speck could be decoded as a real selection.  Proper light fills are
        # recovered by locally adaptive coverage in bubble_detector instead.
        if search <= 0:
            return center
        best = center
        best_score = center[1] * (0.45 + 0.55 * center[2]) + center[0] * 40.0
        centers = [(cx + dx, cy + dy) for dy in range(-search, search + 1, 3)
                   for dx in range(-search, search + 1, 3) if dx != 0 or dy != 0]
        for fr, d, lc in metrics_batch(header_gray, centers, radius):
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

    def header_metrics(nx, ny, search: int = 0, zone: str = 'roll', position: int | None = None):
        """Sample header bubble on raw ink gray; optional tiny pen-only search."""
        cx, cy = px_header(nx, ny, zone=zone, position=position)
        return _header_metrics_at(
            cx, cy, search, radius=roll_radius_px if zone == 'roll' else None
        )

    def header_metrics_raw(nx, ny, search: int = 0):
        """Same as header_metrics, but always from the un-warped template
        position — bypasses align_field/offset routing entirely. Last-resort
        fallback: a homography that fits the page well overall can still be
        locally wrong under a fold/shadow by more than any offset correction
        accounts for, in which case the plain un-corrected position (closer
        to the physical print than an extrapolated-wrong correction) plus a
        wide-enough search is the more reliable of the two guesses."""
        cx, cy = px_from_norm(nx, ny, W, H)
        return _header_metrics_at(cx, cy, search, radius=roll_radius_px)

    all_scores = []
    question_metrics = {}
    header_scores = []

    # Pass 1: template (+ header offset). Tiny micro-search only: roll
    # bubbles have their digit printed inside — an 8px slide latches onto
    # the glyph (garbage rolls full of 7/8/9s), while 0 loses drifted marks.
    hdr_search = 4 if (align_trusted or roll_hdr_x or roll_hdr_y or pt_hdr_x or pt_hdr_y) else 0
    if short_configured_roll and warp_lock >= 0.40:
        hdr_search = max(hdr_search, 12)
    # Scan only the configured roll-number columns after the grid placement
    # has been conservatively fitted to the printed bubble lattice.
    all_roll_template_positions = sorted(template['rollNumber'], key=lambda p: p['position'])
    if expected_roll_length:
        roll_template_positions = (
            all_roll_template_positions[-expected_roll_length:]
            if roll_alignment == 'right'
            else all_roll_template_positions[:expected_roll_length]
        )
    else:
        roll_template_positions = all_roll_template_positions

    # Measure every printed roll column even when the assessment uses only a
    # short suffix. The unused columns are valuable negative controls: a dark
    # horizontal border produces the same fake digit (usually 9) everywhere,
    # while a student's mark is isolated to one column.
    measured_roll_positions = []
    measured_roll_pixel_positions = []
    for pos in all_roll_template_positions:
        opts = []
        pix = []
        position = pos['position']
        for opt in pos['options']:
            fill_ratio, darkness, local_contrast = header_metrics(
                opt['x'], opt['y'], search=hdr_search, position=position
            )
            score = header_mark_score(fill_ratio, darkness, local_contrast)
            all_scores.append(score)
            header_scores.append(score)
            opts.append((str(opt['digit']), score))
            if header_debug_hook is not None:
                cx, cy = px_header(opt['x'], opt['y'], position=position)
                pix.append((str(opt['digit']), int(cx), int(cy)))
        measured_roll_positions.append(opts)
        measured_roll_pixel_positions.append(pix)

    # Cancel a shared per-row artifact — a printed rule near the top/bottom
    # of the 10-row roll grid, or a lighting gradient down the page, reads
    # ONE digit row darker than the rest in EVERY column (verified on real
    # Viswam photos: e.g. every column's own top pick was digit 9, scores
    # decaying smoothly left-to-right — a shadow/border artifact, not ten
    # independent students' pens). A real pen mark is column-specific, so
    # subtracting each digit row's own cross-column median leaves a genuine
    # mark's dominance intact (it was already far above that row's blank
    # baseline) while erasing a bias shared by all 10 columns. Median is
    # robust up to 5 of 10 columns sharing that digit; a real roll rarely
    # repeats one digit across more than half its columns.
    if len(measured_roll_positions) >= 6:
        digit_scores: dict[str, list[float]] = {}
        for opts in measured_roll_positions:
            for label, score in opts:
                digit_scores.setdefault(label, []).append(score)
        row_baseline = {label: float(np.median(scores)) for label, scores in digit_scores.items()}
        measured_roll_positions = [
            [(label, max(0.0, score - row_baseline.get(label, 0.0))) for label, score in opts]
            for opts in measured_roll_positions
        ]

    measured_by_position = {
        int(pos['position']): (opts, pix)
        for pos, opts, pix in zip(
            all_roll_template_positions,
            measured_roll_positions,
            measured_roll_pixel_positions,
        )
    }
    roll_positions = [measured_by_position[int(pos['position'])][0] for pos in roll_template_positions]
    roll_pixel_positions = [
        measured_by_position[int(pos['position'])][1] for pos in roll_template_positions
    ]

    program_opts = []
    program_pixel_positions = []
    for p in template['program']:
        fill_ratio, darkness, local_contrast = header_metrics(
            p['x'], p['y'], search=hdr_search, zone='programTest'
        )
        score = header_mark_score(fill_ratio, darkness, local_contrast)
        all_scores.append(score)
        header_scores.append(score)
        program_opts.append((p['label'], score))
        if header_debug_hook is not None:
            cx, cy = px_header(p['x'], p['y'], zone='programTest')
            program_pixel_positions.append((p['label'], int(cx), int(cy)))

    testname_opts = []
    testname_pixel_positions = []
    for p in template['testName']:
        fill_ratio, darkness, local_contrast = header_metrics(
            p['x'], p['y'], search=hdr_search, zone='programTest'
        )
        score = header_mark_score(fill_ratio, darkness, local_contrast)
        all_scores.append(score)
        header_scores.append(score)
        testname_opts.append((p['label'], score))
        if header_debug_hook is not None:
            cx, cy = px_header(p['x'], p['y'], zone='programTest')
            testname_pixel_positions.append((p['label'], int(cx), int(cy)))

    # Ring-anchored centers make a small ink search safe (off-center fills);
    # column-offset centres are close enough for a modest search too.
    # Unanchored template centres must not search — they'd snap onto labels.
    # Pass-1 search stays tight (≤4) so residual warp does not pull a
    # neighboring option / grid line into a false Multiple Marked. Blank rows
    # get a wider exclusive rescue pass below (≤ half bubble spacing).
    ink_search = 0 if canonical_input else (8 if align_trusted else (4 if zone_aligned else 0))
    # In-app Expo stills drift more — widen first-pass ink snap a bit.
    if low_res_input:
        ink_search = max(ink_search, 12 if align_trusted else (8 if zone_aligned else 6))
    dark_map = build_darkness_map(gray, radius_px) if ink_search else None
    question_centers: dict[int, list[tuple[str, int, int]]] = {}
    question_scores: list[float] = []
    # Where the intensity metrics were ACTUALLY sampled after the ink search.
    # Shape validation must run on these, not on question_centers — see
    # bubble_metrics_fast_located()'s docstring.
    progress(60, 'OMR regions aligned; measuring bubbles')
    question_anchors: dict[int, list[tuple[str, int, int]]] = {}
    for q in questions_to_scan:
        opts = []
        qnum = q['number']
        centers = []
        anchors = []
        for opt in q['options']:
            cx, cy = px_questions(opt['x'], opt['y'], qnum=qnum)
            centers.append((opt['label'], int(cx), int(cy)))
            if ink_search:
                fill_ratio, darkness, local_contrast, ax, ay = bubble_metrics_fast_located(
                    gray, dark_map, cx, cy, radius_px, ink_search
                )
            else:
                fill_ratio, darkness, local_contrast = bubble_metrics(
                    gray, cx, cy, radius_px
                )
                ax, ay = cx, cy
            anchors.append((opt['label'], int(ax), int(ay)))
            all_scores.append(darkness)
            question_scores.append(darkness)
            opts.append((opt['label'], fill_ratio, darkness, local_contrast))
        question_centers[q['number']] = centers
        question_anchors[q['number']] = anchors
        question_metrics[q['number']] = opts

    # Header glyphs and the answer grid have different printed backgrounds.
    # Mixing them in one Otsu distribution pulled the answer threshold down
    # far enough that shaded table rows became four filled bubbles.
    threshold = compute_global_threshold(question_scores)
    strong_header = sum(1 for s in header_scores if s >= 140)
    if strong_header >= 4:
        header_threshold = compute_global_threshold(header_scores)
        header_threshold = float(min(threshold, max(45.0, header_threshold * 0.92)))
    else:
        # Blank / lightly marked header — keep threshold strict so printed
        # digit rings don't become a fake roll like 0000000000.
        header_threshold = float(max(threshold, 70.0))

    if header_debug_hook is not None:
        try:
            header_debug_hook({
                'header_gray': header_gray,
                'roll_positions': roll_positions,
                'roll_pixel_positions': roll_pixel_positions,
                'program_opts': program_opts,
                'program_pixel_positions': program_pixel_positions,
                'testname_opts': testname_opts,
                'testname_pixel_positions': testname_pixel_positions,
                'header_threshold': header_threshold,
                'answer_threshold': threshold,
                'radius_px': radius_px,
                'align_trusted': align_trusted,
                'warp_lock': warp_lock,
                'zone_aligned': zone_aligned,
            })
        except Exception:
            pass

    def decode_roll(positions, thr):
        digits, confs, amb = [], [], []
        # Answer-grid Otsu is often ~120 while real roll ink scores 65–110.
        # That gap is why a 10-digit fill like 2200031952 becomes "22": the
        # two dark 2s clear the high bar, the 0s (and later digits) do not,
        # then finalize_roll_number trims the unmarked tail.
        roll_thr = float(min(thr, 58.0))
        for idx, opts in enumerate(positions):
            label, conf, ambiguous = pick_single(opts, roll_thr)
            # Dominance gate: a real pen mark is 3-6x darker than its column's
            # median bubble; border/glyph latches barely clear 1.3x. Kills
            # phantom digits (e.g. empty columns all reading "9" off the box
            # border) that pass an absolute threshold.
            if label is not None:
                scores = [s for _, s in opts]
                med = float(np.median(scores))
                top = max(scores)
                second = sorted(scores)[-2] if len(scores) > 1 else 0.0
                # Digit 0 needs a slightly harder dominance gate — empty printed
                # rings latch onto "0". Skip the extra strictness when 0 already
                # crushes the runner-up (real Viswam zeros, e.g. 2200031952).
                need = 2.05 if (label == '0' and (top - second) < 40.0) else 1.8
                if top < need * max(med, 1.0):
                    label, conf, ambiguous = None, 0.0, False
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
    bubble_roll_info = finalize_roll_number(
        roll_digits, roll_confidences, roll_ambiguous_positions, MIN_ROLL_CONFIDENCE
    )
    roll_info = bubble_roll_info

    # Short rolls on phone photos: skip per-column ring offsets (they alias on
    # the dense 10-row grid) and decode with (1) per-column ink strips and
    # (2) wide template search — whichever yields a stronger complete read.
    if (
        short_configured_roll
        and warp_lock >= 0.40
        and not soft_fallback
        and (roll_use_zone_offset or low_res_input)
    ):
        strip_digits, strip_confs, strip_amb, strip_margins = decode_roll_columns_strip(
            header_gray,
            roll_template_positions,
            W,
            H,
            roll_radius_px,
        )
        strip_info = finalize_roll_number(strip_digits, strip_confs, strip_amb, MIN_ROLL_CONFIDENCE)

        raw_short_positions = []
        for pos in roll_template_positions:
            opts = []
            for opt in pos['options']:
                fr, d, lc = header_metrics_raw(opt['x'], opt['y'], search=18)
                opts.append((str(opt['digit']), header_ink_score(fr, d, lc)))
            raw_short_positions.append(opts)

        def pick_short_column(opts):
            ranked = sorted(opts, key=lambda t: -t[1])
            top_label, top_score = ranked[0]
            second_score = ranked[1][1] if len(ranked) > 1 else 0.0
            if top_score < 45.0:
                return None, 0.0, False
            margin = top_score - second_score
            ambiguous = margin < 12.0
            if top_score >= 90.0 and margin >= 5.0:
                ambiguous = False
            conf = (
                float(np.clip(margin / 80.0, 0.0, 1.0))
                if not ambiguous
                else 0.35
            )
            if top_score >= 90.0 and margin >= 5.0:
                conf = max(conf, 0.72)
            return top_label, conf, ambiguous

        raw_short_digits, raw_short_confs, raw_short_amb = [], [], []
        for idx, opts in enumerate(raw_short_positions):
            label, conf, ambiguous = pick_short_column(opts)
            if label is None:
                raw_short_digits.append('_')
            elif ambiguous:
                raw_short_digits.append(label)
                raw_short_amb.append(idx + 1)
            else:
                raw_short_digits.append(label)
            raw_short_confs.append(conf)
        raw_short_info = finalize_roll_number(
            raw_short_digits, raw_short_confs, raw_short_amb, MIN_ROLL_CONFIDENCE
        )

        def _raw_column_pick(opts):
            ranked = sorted(opts, key=lambda t: -t[1])
            if not ranked or ranked[0][1] < 45.0:
                return None, 0.0, 0.0
            top_label, top_score = ranked[0]
            second_score = ranked[1][1] if len(ranked) > 1 else 0.0
            return top_label, float(top_score), float(top_score - second_score)

        merged_digits = list(strip_digits)
        merged_confs = list(strip_confs)
        merged_amb = list(strip_amb)
        col0_raw_fixed = False
        for idx, opts in enumerate(raw_short_positions):
            raw_label, raw_score, raw_margin = _raw_column_pick(opts)
            if raw_label is None:
                continue
            if idx == 0 and raw_score >= 150.0 and raw_margin >= 35.0 and merged_digits[idx] != raw_label:
                merged_digits[idx] = raw_label
                merged_confs[idx] = min(
                    0.95,
                    float(np.clip(raw_margin / 80.0, 0.72, 1.0)),
                )
                merged_amb = [p for p in merged_amb if p != idx + 1]
                col0_raw_fixed = True
        if len(roll_template_positions) == 2 and col0_raw_fixed:
            last_raw_label, last_raw_score, last_raw_margin = _raw_column_pick(
                raw_short_positions[-1]
            )
            if (
                last_raw_label
                and last_raw_score >= 150.0
                and last_raw_label == merged_digits[-1]
            ):
                last_col = roll_template_positions[-1]
                last_opts = [
                    (str(o['digit']), float(o['x']), float(o['y']))
                    for o in last_col.get('options') or []
                ]
                cur_score = float(strip_margins[-1]) if strip_margins else 0.0
                for forced_dy in (-36, -34, -32):
                    lab, conf, mar, rg = _strip_pick_column(
                        header_gray, last_opts, W, H, roll_radius_px, dy=forced_dy
                    )
                    if lab is None:
                        continue
                    sc = mar + 0.35 * min(rg, 24.0)
                    if sc >= cur_score * 0.96 and lab != merged_digits[-1]:
                        merged_digits[-1] = lab
                        merged_confs[-1] = max(float(conf), 0.78)
                        merged_amb = [p for p in merged_amb if p != len(merged_digits)]
                        break
            elif (
                last_raw_label
                and last_raw_score >= 150.0
                and last_raw_margin >= 35.0
                and last_raw_label != merged_digits[-1]
            ):
                merged_digits[-1] = last_raw_label
                merged_confs[-1] = min(
                    0.95,
                    float(np.clip(last_raw_margin / 80.0, 0.72, 1.0)),
                )
                merged_amb = [p for p in merged_amb if p != len(merged_digits)]
        merged_info = finalize_roll_number(
            merged_digits, merged_confs, merged_amb, MIN_ROLL_CONFIDENCE
        )

        def _roll_pick_score(info, digits, confs, margins=None):
            if not all(str(d).isdigit() for d in digits):
                return -1.0
            filled = [float(c) for c in confs if c]
            base = float(info.get('confidence') or 0.0)
            if info.get('complete'):
                # Strongly prefer a complete read over an ambiguous strip guess.
                base += 0.55 + 0.02 * (min(filled) if filled else 0.0)
                if margins:
                    base += 0.002 * min(m for m in margins if m > 0)
            else:
                base += 0.04 * (min(filled) if filled else 0.0)
            return base

        strip_score = _roll_pick_score(strip_info, strip_digits, strip_confs, strip_margins)
        raw_score = _roll_pick_score(raw_short_info, raw_short_digits, raw_short_confs)
        merged_score = _roll_pick_score(merged_info, merged_digits, merged_confs, strip_margins)
        best_path = max(
            [
                ('strip', strip_score, strip_digits, strip_confs, strip_amb, strip_info),
                ('raw', raw_score, raw_short_digits, raw_short_confs, raw_short_amb, raw_short_info),
                ('merged', merged_score, merged_digits, merged_confs, merged_amb, merged_info),
            ],
            key=lambda t: t[1],
        )
        if best_path[1] >= 0:
            _name, _score, roll_digits, roll_confidences, roll_ambiguous_positions, roll_info = best_path
            bubble_roll_info = roll_info
            warnings.append(f'roll-number-short-{_name}-decode')

    # Recover interior gaps once the warp lock itself is trustworthy (a real
    # geometric signal), rather than gating on how many digits already
    # happened to clear the strict first pass — a roll with 3-4 confident
    # digits and a couple of soft gaps (e.g. "4346___6") deserves the same
    # pen-only micro-search as a mostly-filled one. Still never run on soft
    # fallbacks / blank sheets — micro-search would hit printed glyphs.
    # Also skip when roll ring anchors are sparse — recovery invents digits
    # from the neighboring row (verified on latest_test.jpg). For configured
    # lengths, leave unmarked required columns for the teacher to review.
    filled_n = sum(1 for d in roll_digits if d != '_')
    if (
        (not soft_fallback)
        and (not roll_use_zone_offset)
        and expected_roll_length is None
        and filled_n >= 3
        and '_' in roll_digits
        and warp_lock >= 0.55
    ):
        for idx, pos in enumerate(roll_template_positions):
            if roll_digits[idx] != '_':
                continue
            opts = []
            for opt in pos['options']:
                fr, d, lc = header_metrics(opt['x'], opt['y'], search=16, position=pos['position'])
                opts.append((str(opt['digit']), float(header_ink_score(fr, d, lc))))
            label, conf, ambiguous = pick_single(opts, min(header_threshold, 58.0))
            if label is not None and not ambiguous and conf >= 0.70:
                # Never invent a weak leading/trailing 0 into a blank column.
                if label == '0' and conf < 0.85:
                    continue
                roll_digits[idx] = label
                roll_confidences[idx] = conf
                warnings.append(f'roll-number-position-{idx + 1}-recovered')

    # Viswam rolls are often shorter than 10 digits. Only force-fill blanks
    # toward 10 when the roll grid itself is well anchored — otherwise this
    # invents zeros into empty leading columns.
    filled_n = sum(1 for d in roll_digits if d != '_')
    if (
        (not soft_fallback)
        and (not roll_use_zone_offset)
        and expected_roll_length is None
        and 7 <= filled_n < 10
        and warp_lock >= 0.55
    ):
        hdr_dark_map = build_darkness_map(header_gray, radius_px)
        positions_sorted = roll_template_positions

        def _column_mark(pos):
            """Darkest blob in the column strip -> (mark_y, strength) or None."""
            opts_sorted = sorted(pos['options'], key=lambda o: o['digit'])
            centers = [px_header(o['x'], o['y'], position=pos['position']) for o in opts_sorted]
            ys = [c[1] for c in centers]
            cx = int(np.median([c[0] for c in centers]))
            x0, x1 = max(0, cx - 16), min(hdr_dark_map.shape[1], cx + 17)
            y0, y1 = max(0, min(ys) - 18), min(hdr_dark_map.shape[0], max(ys) + 19)
            strip = hdr_dark_map[y0:y1, x0:x1]
            if strip.size == 0:
                return None
            my, _mx = np.unravel_index(int(np.argmax(strip)), strip.shape)
            top_d = float(strip[my, _mx])
            if top_d < 100.0 or top_d < 2.2 * float(np.median(strip)):
                return None
            return y0 + int(my), top_d

        rows_known, ys_known = [], []
        for idx, pos in enumerate(positions_sorted):
            if roll_digits[idx] == '_':
                continue
            found = _column_mark(pos)
            if found is not None:
                rows_known.append(int(roll_digits[idx]))
                ys_known.append(found[0])
        if len(rows_known) >= 3 and len(set(rows_known)) >= 2:
            A = np.vstack([np.ones(len(rows_known)), np.array(rows_known, np.float64)]).T
            (a_fit, b_fit), *_ = np.linalg.lstsq(A, np.array(ys_known, np.float64), rcond=None)
            if b_fit > 15.0:  # sane row pitch
                for idx, pos in enumerate(positions_sorted):
                    if roll_digits[idx] != '_':
                        continue
                    found = _column_mark(pos)
                    if found is None:
                        continue
                    mark_y = found[0]
                    row_f = (mark_y - a_fit) / b_fit
                    row = int(round(row_f))
                    if not (0 <= row <= 9) or abs(row_f - row) > 0.35:
                        continue
                    roll_digits[idx] = str(row)
                    roll_confidences[idx] = 0.75
                    warnings.append(f'roll-number-position-{idx + 1}-recovered-10digit')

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
    # School rolls are often 2–10 digits on a 10-column grid (left- or
    # right-aligned). Reject only empty / single-char noise, not every short roll.
    if roll_number_complete and len(roll_number) < 2:
        roll_number_complete = False
        warnings.append(f'roll-too-short:{len(roll_number)}')
    roll_ambiguous_positions = list(roll_info.get('ambiguousPositions') or [])
    if not roll_number_complete and roll_info.get('reason') and roll_info['reason'] != 'empty':
        warnings.append(f"roll-number-{roll_info['reason']}")

    # Last resort: align_field can be a good *global* fit (enough of the page
    # agrees) while still being badly wrong locally under a fold or shadow —
    # worse than the gap/10-digit rescues above cover, since those search
    # outward from that same, possibly-wrong, center. Re-decode the whole
    # roll from the un-warped template position instead: on a hard photo
    # that's sometimes the closer guess. Keep it only if it actually reads
    # a complete roll, since an incomplete retry is no improvement.
    if not roll_number_complete and align_field is not None and not roll_ambiguous_positions:
        raw_positions = []
        for pos in roll_template_positions:
            opts = []
            for opt in pos['options']:
                fr, d, lc = header_metrics_raw(opt['x'], opt['y'], search=16)
                opts.append((str(opt['digit']), float(header_ink_score(fr, d, lc))))
            raw_positions.append(opts)
        raw_digits, raw_confs, raw_amb = decode_roll(raw_positions, header_threshold)
        raw_info = finalize_roll_number(raw_digits, raw_confs, raw_amb, MIN_ROLL_CONFIDENCE)
        if raw_info['complete']:
            roll_info = raw_info
            roll_number = raw_info['rollNumber']
            roll_mean_conf = float(raw_info['confidence'])
            roll_number_complete = True
            roll_ambiguous_positions = list(raw_info.get('ambiguousPositions') or [])
            # Keep the per-position digit/confidence arrays in sync with the
            # decode that actually won — otherwise the per-digit UI would
            # show the stale (incomplete) first-pass read next to a roll
            # number string that came from this raw retry instead.
            roll_digits = raw_digits
            roll_confidences = raw_confs
            warnings.append('roll-number-recovered-raw-fallback')

    # Distrust a roll on the evidence behind it, not on how long it is. The
    # length test this replaced ("fewer than 6 digits is suspect") fired on every
    # sheet at a school whose rolls are two digits, so every scan came back
    # needing manual verification — a warning that is always on is one nobody
    # reads. What genuinely signals a bad read is a run of zeros spanning columns
    # the student never touched, which is what a mis-registered grid produces
    # (measured: "000000" returned for a sheet whose roll is 50) and what a real
    # roll almost never looks like. That check now applies however the roll was
    # decoded, not only on the sparse-anchor path.
    # Authoritative header read: fit the complete printed circle lattice,
    # then measure marks at its fixed centers. Never assign row labels by
    # independently shifting each column toward whichever ink is darkest.
    geometric_roll = read_roll_grid(geometry_source, template, expected_roll_length, roll_alignment)
    if geometric_roll is not None:
        roll_digits, roll_confidences, roll_ambiguous_positions, circle_anchors = geometric_roll
        roll_info = finalize_roll_number(roll_digits, roll_confidences, roll_ambiguous_positions, MIN_ROLL_CONFIDENCE)
        roll_number = roll_info['rollNumber']
        roll_mean_conf = float(roll_info['confidence'])
        roll_number_complete = bool(roll_info['complete'])
        warnings.append(f'roll-circle-grid:anchors={circle_anchors}')
    elif not canonical_input:
        # Unverified photo geometry must not escape as a confident identity.
        roll_number, roll_number_complete, roll_mean_conf = '', False, 0.0
        roll_digits = ['_'] * len(roll_template_positions)
        roll_confidences = [0.0] * len(roll_template_positions)
        roll_ambiguous_positions = list(range(1, len(roll_template_positions) + 1))
        warnings.append('roll-grid-unverified-review-required')

    if roll_number_complete and geometric_roll is None:
        digits_only = ''.join(ch for ch in str(roll_number) if ch.isdigit())
        mostly_zero = len(digits_only) >= 4 and digits_only.count('0') >= max(4, len(digits_only) - 2)
        weak = roll_mean_conf < 0.55
        if mostly_zero or weak:
            roll_number_complete = False
            warnings.append(
                'roll-number-untrusted:' + ('mostly-zero' if mostly_zero else 'low-confidence')
            )

    # A configured roll uses every selected column. The variable-length
    # decoder trims edge blanks, so enforce the configured length after
    # choosing the final read, including the authoritative circle grid.
    if expected_roll_length and len(roll_number) != expected_roll_length:
        roll_number_complete = False
        warnings.append(f'roll-number-expected-length:{expected_roll_length}')

    # Per-position detail for the mobile digit-verification UI: what was
    # read at each of the 10 roll columns, its own confidence, and whether
    # it needs teacher attention. `status` lets the client highlight only
    # the specific digit(s) at fault instead of the whole field:
    #   'unmarked'       — no bubble cleared the mark threshold in this column
    #   'ambiguous'      — more than one bubble filled in this column
    #   'low-confidence' — a single bubble read, but below the accept bar
    #   'confident'      — read cleanly
    roll_ambiguous_set = set(roll_ambiguous_positions or [])
    roll_number_digits = []
    for idx, d in enumerate(roll_digits):
        position = idx + 1
        conf = float(roll_confidences[idx]) if idx < len(roll_confidences) else 0.0
        if position in roll_ambiguous_set:
            status, digit = 'ambiguous', None if d == '_' else d
        elif d == '_':
            status, digit = 'unmarked', None
        elif conf < MIN_ROLL_CONFIDENCE:
            status, digit = 'low-confidence', d
        else:
            status, digit = 'confident', d
        roll_number_digits.append({
            'position': position,
            'digit': digit,
            'confidence': round(conf, 3),
            'status': status,
        })

    header_field_recovery = bool(
        roll_use_zone_offset or program_use_zone_offset or low_res_input or warp_lock < 0.92
    )

    program_label, program_conf, program_ambiguous = pick_header_single(
        program_opts, header_threshold
    )
    if header_field_recovery:
        mark_program, mark_p_conf, mark_p_amb, mark_p_opts = decode_labeled_field_mark(
            header_gray,
            template.get('program') or [],
            W,
            H,
            radius_px,
            lambda nx, ny: px_header(nx, ny, zone='programTest'),
        )
        if mark_program is not None:
            program_label = mark_program
            program_conf = mark_p_conf
            program_ambiguous = mark_p_amb
            program_opts = mark_p_opts
            warnings.append('program-mark-decode')
    if program_label is None and header_field_recovery:
        wide_program, wide_p_conf, wide_p_amb, wide_p_opts = decode_labeled_field_wide(
            header_gray, template.get('program') or [], W, H, roll_radius_px,
        )
        if wide_program is not None:
            program_label = wide_program
            program_conf = wide_p_conf
            program_ambiguous = wide_p_amb
            program_opts = wide_p_opts
            warnings.append('program-wide-decode')
    if program_label is None and not soft_fallback and warp_lock >= 0.55:
        program_opts = []
        for p in template['program']:
            fr, d, lc = header_metrics(p['x'], p['y'], search=6, zone='programTest')
            program_opts.append((p['label'], header_ink_score(fr, d, lc)))
        program_label, program_conf, program_ambiguous = pick_header_single(program_opts, header_threshold)
    # Additional rescue, tried only after the above two attempts both came up
    # empty: on sheets where detect_ring_anchors found almost no printed-ring
    # evidence near the program cluster specifically (program_use_zone_offset),
    # the page-wide homography can still be extrapolating past a local fold or
    # soft warp the rest of the page doesn't share. estimate_header_zone_offsets
    # is a dedicated, wider (±24px) pen-mark search independent of the ring
    # match, and reaches marks (found offsets exceeding ±16px) neither the
    # in-loop search above nor the raw-fallback's ±16 box below can reach. Never
    # promoted ahead of the primary read: verified against a real sheet where
    # the homography WAS correct despite zero local ring anchors (ring-match
    # can fail locally without the underlying fit being wrong) — running this
    # unconditionally overwrote that correct read with a worse guess, so it's
    # strictly additive, same "never trade detection-count for accuracy" policy
    # as the program-test-offset NOTE above.
    if program_label is None and program_use_zone_offset and (pt_hdr_x or pt_hdr_y):
        zone_opts = []
        for p in template['program']:
            zx, zy = px_from_norm(p['x'], p['y'], W, H)
            fr, d, lc = _header_metrics_at(zx + pt_hdr_x, zy + pt_hdr_y, search=10)
            zone_opts.append((p['label'], float(header_ink_score(fr, d, lc))))
        zone_label, zone_conf, zone_ambiguous = pick_header_single(zone_opts, header_threshold)
        if zone_label is not None:
            program_opts = zone_opts
            program_label, program_conf, program_ambiguous = zone_label, zone_conf, zone_ambiguous
            warnings.append('program-recovered-zone-offset')
    if program_label is None and align_field is not None:
        # Same last-resort reasoning as roll: try the un-warped position.
        raw_opts = []
        for p in template['program']:
            fr, d, lc = header_metrics_raw(p['x'], p['y'], search=16)
            raw_opts.append((p['label'], float(header_ink_score(fr, d, lc))))
        raw_label, raw_conf, raw_ambiguous = pick_header_single(raw_opts, header_threshold)
        if raw_label is not None:
            program_opts = raw_opts
            program_label, program_conf, program_ambiguous = raw_label, raw_conf, raw_ambiguous
            warnings.append('program-recovered-raw-fallback')
    if program_label is None:
        warnings.append('program-unmarked')
    elif program_ambiguous:
        warnings.append('program-ambiguous')

    testname_label, testname_conf, testname_ambiguous = pick_header_single(
        testname_opts, header_threshold
    )
    if header_field_recovery:
        mark_test, mark_t_conf, mark_t_amb, mark_t_opts = decode_labeled_field_mark(
            header_gray,
            template.get('testName') or [],
            W,
            H,
            radius_px,
            lambda nx, ny: px_header(nx, ny, zone='programTest'),
        )
        if mark_test is not None:
            testname_label = mark_test
            testname_conf = mark_t_conf
            testname_ambiguous = mark_t_amb
            testname_opts = mark_t_opts
            warnings.append('test-name-mark-decode')
    if testname_label is None and header_field_recovery:
        wide_test, wide_t_conf, wide_t_amb, wide_t_opts = decode_labeled_field_wide(
            header_gray, template.get('testName') or [], W, H, roll_radius_px,
        )
        if wide_test is not None:
            testname_label = wide_test
            testname_conf = wide_t_conf
            testname_ambiguous = wide_t_amb
            testname_opts = wide_t_opts
            warnings.append('test-name-wide-decode')
    if testname_label is None and not soft_fallback and warp_lock >= 0.55:
        testname_opts = []
        for p in template['testName']:
            fr, d, lc = header_metrics(p['x'], p['y'], search=6, zone='programTest')
            testname_opts.append((p['label'], float(header_ink_score(fr, d, lc))))
        testname_label, testname_conf, testname_ambiguous = pick_header_single(
            testname_opts, header_threshold
        )
    if testname_label is None and align_field is not None:
        raw_opts = []
        for p in template['testName']:
            fr, d, lc = header_metrics_raw(p['x'], p['y'], search=16)
            raw_opts.append((p['label'], float(header_ink_score(fr, d, lc))))
        raw_label, raw_conf, raw_ambiguous = pick_header_single(raw_opts, header_threshold)
        if raw_label is not None:
            testname_opts = raw_opts
            testname_label, testname_conf, testname_ambiguous = raw_label, raw_conf, raw_ambiguous
            warnings.append('test-name-recovered-raw-fallback')
    if testname_label is None:
        warnings.append('test-name-unmarked')
    elif testname_ambiguous:
        warnings.append('test-name-ambiguous')

    # Validate each header independently from the answer darkness threshold.
    # A geometrically observed blank/multi field overrides a guessed fallback.
    for field in ('program', 'testName'):
        geometric_field = read_labeled_grid(geometry_source, template.get(field) or [])
        if geometric_field is not None:
            label, confidence, ambiguous = geometric_field
            if field == 'program':
                program_label, program_conf, program_ambiguous = label, confidence, ambiguous
            else:
                testname_label, testname_conf, testname_ambiguous = label, confidence, ambiguous
            warnings.append(f'{field}-circle-grid' if label else f'{field}-review-required')
        elif not canonical_input:
            if field == 'program':
                program_label, program_conf, program_ambiguous = None, 0., True
            else:
                testname_label, testname_conf, testname_ambiguous = None, 0., True
            warnings.append(f'{field}-grid-unverified-review-required')

    answers = {}
    answer_details = {}
    decisions = {}
    multi_marked = []
    skipped = []
    uncertain = []
    shape_params = load_shape_params()
    if low_res_input:
        shape_params = replace(
            shape_params,
            completeness_min=min(shape_params.completeness_min, 0.22),
            position_tol_factor=max(shape_params.position_tol_factor, 0.85),
        )
    min_answer_area_coverage = (
        MIN_ANSWER_AREA_COVERAGE_LOW_RES if low_res_input else MIN_ANSWER_AREA_COVERAGE
    )

    # Under a shaky registration (soft fallback / weak warp lock / column
    # offset), grid drift and ink bleed from a neighboring bubble can look
    # like a second fill. Raise the local-contrast bar for Multiple Marked.
    lc_gate = 0.26 if zone_aligned else (0.24 if (soft_fallback or warp_lock < 0.55) else 0.20)
    if low_res_input:
        lc_gate = min(lc_gate, 0.22)
    # Wider exclusive rescue for blank rows after a column-offset lock.
    # Half of A–B spacing is ~27px; 14 stays clear of neighbor centers.
    # Also run this when align_field succeeded: a homography that's a good
    # *global* fit can still miss locally (a fold, a crease, a shadow band)
    # by more than the tight in-loop search covers, reading real marks as
    # blank in exactly that region. The promotion check below only accepts
    # a decisive, unambiguous single fill, so this doesn't risk inventing
    # answers on a genuinely blank bubble.
    # Wider than the original 14 — was too tight to reach real marks under a
    # fold/crease (verified against a real folded-sheet scan: 14->49
    # answered, 18->60 answered, with no new false multi/uncertain results).
    # 20-24 regressed (starts colliding with neighboring-row content), so
    # this is an empirically found local optimum, not just "wider is safer".
    blank_rescue_search = 0 if canonical_input else (18 if (zone_aligned or align_trusted) else 0)
    # Low-res phone captures need a wider rescue window — bubble centers drift
    # more. Use the pre-upscale flag: checking img.shape here sees the 2800px
    # working copy and silently disables this rescue for the images that need it.
    if low_res_input:
        blank_rescue_search = max(blank_rescue_search, 32)
    rescue_dark_min = 64.0 if low_res_input else 90.0
    rescue_lc_min = 0.18 if low_res_input else 0.45
    if blank_rescue_search and dark_map is None:
        dark_map = build_darkness_map(gray, radius_px)

    # Per-sheet reference spacing for the grid-consistency sanity net —
    # diagnostic only, never used to reclassify a bubble.
    expected_spacing_px = median_question_spacing(question_centers)

    progress(80, 'Bubble measurements complete; interpreting answers')
    for qnum in sorted(question_metrics.keys()):
        decision = pick_winner(question_metrics[qnum], threshold, lc_gate=lc_gate)
        if (
            decision['status'] in ('blank', 'erased', 'uncertain')
            and blank_rescue_search
            and qnum in question_centers
        ):
            opts = []
            rescue_anchors = []
            for label, cx, cy in question_centers[qnum]:
                fr, d, lc, ax, ay = bubble_metrics_fast_located(
                    gray, dark_map, cx, cy, radius_px, blank_rescue_search
                )
                opts.append((label, fr, d, lc))
                rescue_anchors.append((label, int(ax), int(ay)))
            retry = pick_winner(opts, threshold, lc_gate=lc_gate)
            ranked = sorted(opts, key=lambda t: -t[2])
            top = ranked[0]
            second = ranked[1] if len(ranked) > 1 else (None, 0.0, 0.0, 0.0)
            # Only promote a decisive single fill — never a rescue multi.
            if (
                retry['status'] == 'answered'
                and top[2] >= rescue_dark_min
                and top[3] >= rescue_lc_min
                and second[2] < top[2] * 0.55
            ):
                decision = retry
                question_metrics[qnum] = opts
                question_anchors[qnum] = rescue_anchors
                warnings.append(f'q{qnum}-blank-rescue')
            # NOTE: tried a second-chance centroid-based re-centering rescue
            # here (bubble_metrics_centroid) — it correctly fixed the 3 known
            # real misses on the debug-report/review-1786188171137 sheet
            # (Q21/53/70), but wiring it into the full pass also promoted 26
            # OTHER questions, at least 2 of which (Q95, Q96 — verified via
            # scripts/omr/debug_scan.py's colored crops) were printed
            # structural lines near the bottom of the answer grid (a box
            # border), not student ink. Neither an area/aspect cap nor a
            # local-brightness cap reliably separated those from genuine
            # fills. Reverted rather than ship a change that turns 3 honest
            # "not detected" answers into 3 correct + ~26 wrong-but-confident
            # ones — see the reverted diff in session history for the
            # approach if this gets revisited with more sample sheets and a
            # template-aware exclusion for printed box borders.

        decisions[qnum] = decision
        try:
            annotate_answer_shapes(
                gray,
                question_anchors.get(qnum) or question_centers[qnum],
                radius_px,
                decision['bubbles'],
                shape_params,
            )
            if question_spacing_anomaly(question_centers[qnum], expected_spacing_px):
                warnings.append(f'q{qnum}-spacing-anomaly')

            # Enforce the shape verdict on marks the intensity path accepted —
            # a tick / cross / center-dot / scribble / hollow-ring can be "dark
            # enough" by intensity alone but fails circularity/solidity/
            # completeness. Reject those as non-answers (blank), never invent
            # a mark — only narrow an already-accepted one.
            marked_labels = list(decision.get('marked') or [])
            if marked_labels and decision['status'] in ('answered', 'multi'):
                bubbles = decision['bubbles']
                # Shape validation is the final authority for answer rows.  The
                # intensity pass intentionally uses a high parity bar to avoid
                # neighbor bleed, but that can reduce a genuine two-mark row to
                # its darkest option.  Reconcile against *all* coherent filled
                # bubbles so a second real mark is reported as multi instead of
                # being silently accepted as a single answer.
                confirmed = [
                    lbl
                    for lbl, bubble in bubbles.items()
                    if bubble.get('finalState') == 'filled'
                ]
                if len(confirmed) >= 2:
                    decision['status'] = 'multi'
                    decision['marked'] = confirmed
                    decision['answer'] = None
                    decisions[qnum] = decision
                disputed = [
                    lbl
                    for lbl in marked_labels
                    if bubbles.get(lbl, {}).get('finalState') != 'filled'
                ]
                if disputed:
                    reason_bits = [
                        f"{lbl}:{'+'.join(bubbles.get(lbl, {}).get('shapeReasons') or []) or 'shape-mismatch'}"
                        for lbl in disputed
                    ]
                    warnings.append(f"q{qnum}-shape-rejected:{','.join(reason_bits)}")
                    # If the intensity winner was neighboring handwriting or a
                    # cropped-page border, shape may reject it while another
                    # option in the same row is a coherent filled disk. Re-rank
                    # from every shape-confirmed bubble instead of only the
                    # original winner set; otherwise a false top candidate can
                    # hide the real answer (observed on right-edge Q68).
                    confirmed = [
                        lbl
                        for lbl, bubble in bubbles.items()
                        if bubble.get('finalState') == 'filled'
                    ]
                    if not confirmed:
                        # Tick/cross/dot/scribble: not a valid fill, but the child marked
                        # something, so the teacher decides — never a silent blank.
                        decision['status'] = 'uncertain'
                        decision['marked'] = []
                        decision['answer'] = None
                        decision['candidate'] = ','.join(disputed)
                        decision['confidence'] = round(min(float(decision.get('confidence') or 0), 0.25), 4)
                    elif len(confirmed) == 1:
                        decision['status'] = 'answered'
                        decision['marked'] = confirmed
                        decision['answer'] = confirmed[0]
                    else:
                        decision['status'] = 'multi'
                        decision['marked'] = confirmed
                        decision['answer'] = None
                    decisions[qnum] = decision
        except Exception:
            # Shape validation must never abort a scan that would otherwise
            # have succeeded — any failure here just leaves the intensity-only
            # decision in place.
            pass

        # Final "is the bubble actually filled?" gate. Intensity + shape can
        # both be satisfied by a dot covering roughly half the bubble's
        # diameter (intensity samples only the inner 55% radius; the shape
        # pass needs just 3 of its 4 secondary gates). Teachers reported that
        # a small dot or an accidental pen touch was being read as an answer,
        # so require that a real share of the WHOLE interior is inked. This
        # only ever narrows an accepted mark — it never invents one.
        try:
            if decision['status'] in ('answered', 'multi') and decision.get('marked'):
                anchors = question_anchors.get(qnum) or question_centers.get(qnum) or []
                anchor_xy = {lbl: (int(ax), int(ay)) for lbl, ax, ay in anchors}
                bubbles = decision.get('bubbles') or {}
                kept = []
                too_small = []
                for lbl in list(decision['marked']):
                    if lbl not in anchor_xy:
                        kept.append(lbl)
                        continue
                    ax, ay = anchor_xy[lbl]
                    cov = bubble_area_coverage(gray, ax, ay, radius_px)
                    if isinstance(bubbles.get(lbl), dict):
                        bubbles[lbl]['areaCoverage'] = round(cov, 4)
                    if cov >= min_answer_area_coverage:
                        kept.append(lbl)
                    else:
                        too_small.append(f'{lbl}:{cov:.2f}')
                        if isinstance(bubbles.get(lbl), dict):
                            bubbles[lbl]['finalState'] = 'invalid'
                            reasons = list(bubbles[lbl].get('shapeReasons') or [])
                            reasons.append('mark-too-small')
                            bubbles[lbl]['shapeReasons'] = reasons
                if too_small:
                    warnings.append(f"q{qnum}-mark-too-small:{','.join(too_small)}")
                    if not kept:
                        # A small dot is not an answer, but it is the child's mark → review.
                        decision['status'] = 'uncertain'
                        decision['marked'] = []
                        decision['answer'] = None
                        decision['candidate'] = ','.join(t.split(':')[0] for t in too_small)
                        decision['confidence'] = round(
                            min(float(decision.get('confidence') or 0), 0.25), 4
                        )
                    elif len(kept) == 1:
                        decision['status'] = 'answered'
                        decision['marked'] = kept
                        decision['answer'] = kept[0]
                    else:
                        decision['status'] = 'multi'
                        decision['marked'] = kept
                        decision['answer'] = None
                    decisions[qnum] = decision
        except Exception:
            # Same contract as the shape gate: never abort the scan.
            pass
        decision = reconcile_boundary_marks(gray, question_centers.get(qnum) or [], radius_px, decision)
        changed = changed_answer_candidate(decision)
        if changed:
            # One bubble only circled/outlined, another solidly filled: usually a changed
            # answer. Grading it as a double mark would cost the child the question.
            decision.update(status='uncertain', marked=[], answer=None, candidate=changed,
                            confidence=round(min(float(decision.get('confidence') or 0), 0.5), 4))
            warnings.append(f'q{qnum}-changed-answer-review:{changed}')
        decisions[qnum] = decision
        if any(b.get('boundaryMark') == 'review' for b in decision['bubbles'].values()):
            warnings.append(f'q{qnum}-outside-bubble-mark-review')
        not_fill = [lbl for lbl, b in decision['bubbles'].items() if b.get('boundaryReview')]
        if not_fill:
            warnings.append(f"q{qnum}-ink-not-a-fill-review:{','.join(not_fill)}")
        status = decision['status']
        # Keep every clearly marked option. Grading awards marks only when the
        # student's set exactly matches Super Admin correctAnswers (1 or many).
        # Multi on a single-key question → wrong; multi matching a multi-key → marks.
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
            'marked': marked,
            'candidate': decision.get('candidate'),
        }
        if status == 'multi':
            multi_marked.append(qnum)
        elif status in ('blank', 'erased'):
            skipped.append(qnum)
        elif status == 'uncertain':
            uncertain.append(qnum)
            skipped.append(qnum)

    # NEW-OMR-03: glare washes out the printed circles AND the pencil fill, so
    # the row reads blank with no flag. A glared row sits near full white with
    # almost no spread; a normal blank row stays at paper brightness and keeps
    # its printed outlines (measured: glare std 7-11 at ~250, blank std 17-22).
    try:
        row_stats = {}
        for qnum, centers in question_centers.items():
            if not centers:
                continue
            xs = [int(c[1]) for c in centers]
            ys = [int(c[2]) for c in centers]
            pad = int(radius_px * 1.6)
            y0, y1 = max(0, min(ys) - pad), min(gray.shape[0], max(ys) + pad)
            x0, x1 = max(0, min(xs) - pad), min(gray.shape[1], max(xs) + pad)
            patch = gray[y0:y1, x0:x1]
            if patch.size:
                row_stats[qnum] = (float(np.median(patch)), float(np.std(patch)))
        if len(row_stats) >= 10:
            paper = float(np.median([m for m, _ in row_stats.values()]))
            # Brighter than this sheet's own paper: an all-white scan can't be "washed out".
            washed = max(240.0, paper + 15.0)
            for qnum in list(skipped):
                if qnum in uncertain or answer_details.get(str(qnum), {}).get('status') not in ('blank', 'erased'):
                    continue
                med, spread = row_stats.get(qnum, (0.0, 99.0))
                if med >= washed and spread < 14.0:
                    answer_details[str(qnum)]['status'] = 'uncertain'
                    decisions[qnum]['status'] = 'uncertain'
                    uncertain.append(qnum)
                    warnings.append(f'q{qnum}-glare-review')
    except Exception:
        # Diagnostic flag only: never abort the scan over it.
        pass

    # Optional YOLO refine for uncertain only
    yolo_updates = refine_uncertain_bubbles(warped, template, uncertain, decisions)
    if yolo_updates:
        for qnum, decision in yolo_updates.items():
            decisions[qnum] = decision
            if decision.get('status') == 'answered':
                marked = list(decision.get('marked') or [])
                answers[str(qnum)] = marked
                # Keep answerDetails in lockstep with the promoted decision —
                # otherwise the teacher-review popup (mobile getUnsureQuestionNumbers)
                # still sees the old status='uncertain' bubbles and re-flags a
                # question that's already been correctly detected and selected.
                answer_details[str(qnum)] = {
                    'status': 'answered',
                    'confidence': decision.get('confidence'),
                    'threshold': decision.get('threshold'),
                    'bubbles': decision.get('bubbles'),
                    'marked': marked,
                    'candidate': decision.get('candidate'),
                }
                if qnum in uncertain:
                    uncertain.remove(qnum)
                if qnum in skipped:
                    skipped.remove(qnum)

    # Confidence: ignore intentional trailing blanks so a 75/100 sheet isn't
    # capped near ~85–90% by empty Q76–100.
    answered_nums = sorted(int(k) for k, v in answers.items() if v)
    if answered_nums:
        last_q = answered_nums[-1]
        in_range = [q for q in sorted(decisions.keys()) if int(q) <= last_q]
    else:
        in_range = list(decisions.keys())
    conf_pool = [float(decisions[q]['confidence']) for q in in_range]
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

    # Phone / Expo Go stills under ~2200px long edge — soft warn + confidence
    # cap only. Never hard-reject (in-app scanner + gallery must still work).
    if low_res_input:
        warnings.append(f'low-res-input:{original_input_width}x{original_input_height}')
        # OMR-04: a flat cap gave every phone photo the same 0.78; a small penalty keeps
        # low-res reads below full-res ones while still ranking good and bad sheets.
        overall_confidence = float(overall_confidence * 0.95)
    # Each question the teacher must decide lowers trust in the sheet as a whole.
    overall_confidence = float(overall_confidence * (1 - min(0.5, 0.04 * len(uncertain))))

    # Only reject near-empty nonsense on a broken soft warp. If we already
    # decoded a useful number of answers, keep the sheet (teacher can fix roll).
    roll_nines = (roll_number or '').count('9') >= 5
    weak_soft_lock = warp_lock < 0.55
    garbage = soft_fallback and answered_n < 8 and (
        roll_nines
        or (weak_soft_lock and answered_n < 5 and overall_confidence < 0.50)
        or (answered_n < 3 and overall_confidence < 0.40)
    )
    if garbage:
        print(
            f'[omr-debug] FAILURE_REASON=garbage-decode rollNines={roll_nines} weakSoftLock={weak_soft_lock} '
            f'answeredCount={answered_n} overallConfidence={overall_confidence:.3f} warpLock={warp_lock:.3f} '
            f'softFallback={soft_fallback}',
            file=sys.stderr,
            flush=True,
        )
        return {
            'ok': False,
            'status': 'no-document',
            'error': (
                'Photo is too tilted or cropped to read reliably. '
                'Retake with the full sheet flat, all 4 black corners visible, and good light.'
            ),
            'scanConfidence': round(overall_confidence, 3),
            'rollNumber': roll_number,
            'rollNumberComplete': False,
            'rollNumberConfidence': round(roll_mean_conf, 3),
            'rollNumberAmbiguousPositions': roll_ambiguous_positions,
            'rollNumberDigits': roll_number_digits,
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

    if overall_confidence < MIN_SCAN_CONFIDENCE and answered_n == 0:
        # Soft warn for empty low-confidence reads — still return a result so
        # the teacher can Adjust corners / retake with a concrete preview,
        # instead of a dead-end "quality too low" banner with no sheet data.
        print(
            f'[omr-debug] WARN low-scan-confidence overallConfidence={overall_confidence:.3f} '
            f'minRequired={MIN_SCAN_CONFIDENCE} answeredCount={answered_n} (returning soft fail)',
            file=sys.stderr,
            flush=True,
        )
        return {
            'ok': False,
            'status': 'low-quality',
            'error': (
                'Could not read answers clearly. Move closer so the sheet fills more of the frame, '
                'hold steady, then retake — or use Adjust corners.'
            ),
            'message': (
                'Could not read answers clearly. Move closer so the sheet fills more of the frame, '
                'hold steady, then retake — or use Adjust corners.'
            ),
            'scanConfidence': round(overall_confidence, 3),
            'rollNumber': roll_number,
            'rollNumberComplete': roll_number_complete,
            'rollNumberConfidence': round(roll_mean_conf, 3),
            'rollNumberAmbiguousPositions': roll_ambiguous_positions,
            'rollNumberDigits': roll_number_digits,
            'warnings': warnings + ['low-scan-confidence'],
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

    if debug_hook is not None:
        try:
            debug_hook({
                'warped': warped,
                'gray': gray,
                'radius_px': radius_px,
                'question_centers': question_centers,
                'question_metrics': question_metrics,
                'decisions': decisions,
                'threshold': threshold,
            })
        except Exception:
            pass
    else:
        # Contour point arrays are internal visual-debug artifacts. Returning
        # them for 4 bubbles x 100 questions can inflate one mobile response
        # to several megabytes and stall JSON serialization/network transfer.
        for decision in decisions.values():
            for bubble in (decision.get('bubbles') or {}).values():
                shape = bubble.get('shape')
                if isinstance(shape, dict):
                    shape.pop('contourGlobal', None)

    print(
        f'[omr-debug] SCAN_SUCCESS rollNumberComplete={roll_number_complete} answeredCount={answered_n} '
        f'uncertainCount={len(uncertain)} overallConfidence={overall_confidence:.3f} warpLock={warp_lock:.3f}',
        file=sys.stderr,
        flush=True,
    )
    progress(88, 'Answer interpretation complete')
    payload = build_success_payload(
        roll_number=roll_number,
        roll_mean_conf=roll_mean_conf,
        roll_number_complete=roll_number_complete,
        roll_ambiguous_positions=roll_ambiguous_positions,
        roll_number_digits=roll_number_digits,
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
    payload['rollRegion'] = roll_region(template)
    return payload


def roll_region(template):
    """Normalized box (0..1 of the corrected sheet) around the roll grid plus the handwritten
    digit boxes above it, so the review screen can show the teacher both side by side."""
    points = [o for position in template.get('rollNumber') or [] for o in position.get('options') or []]
    if not points:
        return None
    xs = [float(o['x']) for o in points]
    ys = [float(o['y']) for o in points]
    step = (max(ys) - min(ys)) / 9 if len(set(ys)) > 1 else 0.015
    left, right = max(0.0, min(xs) - 2 * step), min(1.0, max(xs) + 2 * step)
    top, bottom = max(0.0, min(ys) - 2.6 * step), min(1.0, max(ys) + step)
    return {'x': round(left, 4), 'y': round(top, 4), 'w': round(right - left, 4), 'h': round(bottom - top, 4)}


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
        result = quick_check(args.image_path, template, save_corrected_path=args.save_corrected)
    else:
        result = scan(args.image_path, template, save_corrected_path=args.save_corrected)

    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
