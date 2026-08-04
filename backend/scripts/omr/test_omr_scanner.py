#!/usr/bin/env python3
"""
Self-contained accuracy tests for omr_scanner.py.

Generates synthetic filled answer sheets from the calibrated template
(known ground-truth roll number / program / test name / answers), runs
the scanner against them, and asserts the output matches. Covers the
photographed-sheet case too (sheet pasted on a background canvas with
rotation + perspective skew) to exercise the document-boundary warp.

No external test framework required — run directly:
    python test_omr_scanner.py
Exits 0 if all cases pass, 1 otherwise.
"""

import os
import sys
import json
from unittest import mock

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import omr_scanner as scanner  # noqa: E402

_BACKEND = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)
from omr import scanner as _scanner_mod  # noqa: E402
from omr.bubble_detector import px_from_norm, _metrics_at as _real_metrics_at  # noqa: E402
from omr.template_loader import template_size as _template_size  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
TEMPLATE_PATH = os.path.join(HERE, 'omr_template.json')
REFERENCE_PATH = os.path.join(HERE, 'omr_template_reference.png')

PASS = []
FAIL = []


def check(name, condition, detail=''):
    if condition:
        PASS.append(name)
        print(f'PASS: {name}')
    else:
        FAIL.append(name)
        print(f'FAIL: {name}  {detail}')


def make_filled_sheet(template, roll_digits, program_label, testname_label, answer_map):
    """answer_map: {question_number: [letters]} — supports multi-mark."""
    img = cv2.imread(REFERENCE_PATH)
    W, H = template['canonicalWidth'], template['canonicalHeight']
    radius_px = template['bubbleRadiusNorm'] * ((W + H) / 2.0)

    def fill(xnorm, ynorm):
        cx, cy = int(round(xnorm * W)), int(round(ynorm * H))
        cv2.circle(img, (cx, cy), int(radius_px * 0.85), (35, 35, 35), -1)

    for pos, digit in zip(template['rollNumber'], roll_digits):
        for opt in pos['options']:
            if str(opt['digit']) == str(digit):
                fill(opt['x'], opt['y'])

    if program_label:
        for p in template['program']:
            if p['label'] == program_label:
                fill(p['x'], p['y'])

    if testname_label:
        for p in template['testName']:
            if p['label'] == testname_label:
                fill(p['x'], p['y'])

    qmap = {q['number']: q for q in template['questions']}
    for qnum, letters in answer_map.items():
        for opt in qmap[qnum]['options']:
            if opt['label'] in letters:
                fill(opt['x'], opt['y'])

    return img


def paste_on_background_with_perspective(sheet_img, out_size=(1800, 2600), angle_deg=4, margin_frac=0.08):
    """Simulate a phone photo: sheet on a plain background, slightly rotated
    and perspective-skewed, so the boundary-detection + warp path is exercised
    the same way it would be on a real capture."""
    sh, sw = sheet_img.shape[:2]
    ow, oh = out_size
    bg = np.full((oh, ow, 3), (210, 200, 190), dtype=np.uint8)  # desk-like background
    rng = np.random.default_rng(42)
    bg += rng.integers(-4, 4, bg.shape, dtype=np.int16).astype(np.uint8)

    margin_x = int(ow * margin_frac)
    margin_y = int(oh * margin_frac)
    dst_w = ow - 2 * margin_x
    dst_h = oh - 2 * margin_y

    src_pts = np.array([[0, 0], [sw, 0], [sw, sh], [0, sh]], dtype='float32')
    # Slight perspective skew on the destination quad, plus rotation.
    base = np.array([
        [margin_x, margin_y],
        [margin_x + dst_w, margin_y],
        [margin_x + dst_w, margin_y + dst_h],
        [margin_x, margin_y + dst_h],
    ], dtype='float32')
    skew = np.array([[6, -4], [-8, 5], [7, -6], [-5, 8]], dtype='float32')
    dst_pts = base + skew

    center = (ow / 2, oh / 2)
    rot = cv2.getRotationMatrix2D(center, angle_deg, 1.0)
    ones = np.ones((4, 1), dtype='float32')
    dst_pts_h = np.hstack([dst_pts, ones])
    dst_pts_rot = (rot @ dst_pts_h.T).T.astype('float32')

    matrix = cv2.getPerspectiveTransform(src_pts, dst_pts_rot)
    warped_sheet = cv2.warpPerspective(sheet_img, matrix, (ow, oh), borderValue=(255, 255, 255))
    mask = cv2.warpPerspective(np.full((sh, sw), 255, dtype=np.uint8), matrix, (ow, oh))
    mask3 = cv2.merge([mask, mask, mask])
    composite = np.where(mask3 > 0, warped_sheet, bg)
    return composite.astype(np.uint8)


def run():
    template = scanner.load_template(TEMPLATE_PATH)
    tmp_dir = os.path.join(HERE, '_test_fixtures')
    os.makedirs(tmp_dir, exist_ok=True)

    # --- Case 1: blank sheet -> reject (incomplete roll, no manual-fix path) ---
    blank_path = os.path.join(tmp_dir, 'blank.png')
    cv2.imwrite(blank_path, cv2.imread(REFERENCE_PATH))
    result = scanner.scan(blank_path, TEMPLATE_PATH)
    check('blank/rejected', result['ok'] is False, result)
    check(
        'blank/roll-error',
        'roll' in str(result.get('error') or '').lower(),
        result.get('error'),
    )
    check('blank/roll-incomplete', result.get('rollNumberComplete') is False)
    # Blank sheet may still yield garbage digit guesses under Otsu; the hard
    # reject above is what matters — don't assert a specific digit string.

    # --- Case 1b: winner-take-all unit — single clear fill wins; noise stays blank ---
    wta = scanner.pick_winner(
        [('A', 0.55, 140.0), ('B', 0.04, 28.0), ('C', 0.05, 30.0), ('D', 0.03, 25.0)],
        darkness_threshold=60.0,
    )
    check('wta/single-winner', wta['marked'] == ['A'] and wta['status'] == 'answered', wta)
    check('wta/has-bubble-confidence', 'A' in wta['bubbles'] and 'confidence' in wta['bubbles']['A'], wta)
    wta_blank = scanner.pick_winner(
        [('A', 0.05, 32.0), ('B', 0.04, 28.0), ('C', 0.06, 35.0), ('D', 0.03, 25.0)],
        darkness_threshold=60.0,
    )
    check('wta/all-blank', wta_blank['status'] == 'blank' and wta_blank['marked'] == [], wta_blank)
    wta_multi = scanner.pick_winner(
        [('A', 0.52, 135.0), ('B', 0.04, 28.0), ('C', 0.50, 130.0), ('D', 0.03, 25.0)],
        darkness_threshold=60.0,
    )
    check(
        'wta/multi-marked',
        wta_multi['status'] == 'multi' and sorted(wta_multi['marked']) == ['A', 'C'],
        wta_multi,
    )
    # Weaker second fill (neighbor bleed) must not become Multiple Marked
    wta_bleed = scanner.pick_winner(
        [
            ('A', 0.45, 120.0, 0.55),
            ('B', 0.22, 70.0, 0.38),
            ('C', 0.04, 25.0, 0.05),
            ('D', 0.03, 22.0, 0.04),
        ],
        darkness_threshold=60.0,
        lc_gate=0.35,
    )
    check(
        'wta/bleed-not-multi',
        wta_bleed['status'] == 'answered' and wta_bleed['marked'] == ['A'],
        wta_bleed,
    )

    # --- Case 2: fully specified sheet, direct (already-cropped) capture ---
    roll = '0102030405'
    answer_map = {1: ['A'], 2: ['B'], 3: ['C'], 4: ['D'], 5: ['A'], 50: ['B'], 100: ['D']}
    sheet = make_filled_sheet(template, roll, 'Risers+', 'OT-2', answer_map)
    direct_path = os.path.join(tmp_dir, 'direct.png')
    cv2.imwrite(direct_path, sheet)
    result = scanner.scan(direct_path, TEMPLATE_PATH)
    check('direct/ok', result['ok'], result)
    check('direct/roll-number', result['rollNumber'] == roll, result['rollNumber'])
    check('direct/roll-complete', result['rollNumberComplete'])
    check('direct/program', result['program'] == 'Risers+', result['program'])
    check('direct/testname', result['testName'] == 'OT-2', result['testName'])
    for qnum, letters in answer_map.items():
        got = result['answers'][str(qnum)]
        check(f'direct/answer-Q{qnum}', got == letters, got)
    check('direct/answered-count', result['answeredCount'] == len(answer_map), result['answeredCount'])
    check('direct/no-multimark', result['multiMarkedQuestions'] == [])
    check('direct/scan-confidence', result.get('scanConfidence', 0) >= scanner.MIN_SCAN_CONFIDENCE, result.get('scanConfidence'))
    check('direct/answer-details', isinstance(result.get('answerDetails'), dict) and '1' in result['answerDetails'])
    check(
        'direct/one-answer-only',
        all(len(v) <= 1 for k, v in result['answers'].items() if int(k) not in result.get('multiMarkedQuestions', [])),
        {k: v for k, v in result['answers'].items() if len(v) > 1},
    )

    # Short school roll (2 digits) — trailing blank columns must be OK
    short_roll = '45'
    short_sheet = make_filled_sheet(template, short_roll, 'Risers+', 'OT-2', {1: ['A'], 2: ['B']})
    short_path = os.path.join(tmp_dir, 'short_roll.png')
    cv2.imwrite(short_path, short_sheet)
    short_result = scanner.scan(short_path, TEMPLATE_PATH)
    check('short-roll/ok', short_result['ok'], short_result)
    check('short-roll/number', short_result.get('rollNumber') == short_roll, short_result.get('rollNumber'))
    # Business rule (Aug 2026): Viswam rolls are ALWAYS 10 digits — a short
    # decode must be flagged for teacher entry, never accepted as complete.
    check('short-roll/flagged-incomplete', short_result.get('rollNumberComplete') is False, short_result)

    # --- Case 3: multi-marked question (two options bubbled) ---
    sheet_mm = make_filled_sheet(template, roll, 'Prime+', 'GT-1', {7: ['A', 'C']})
    mm_path = os.path.join(tmp_dir, 'multimark.png')
    cv2.imwrite(mm_path, sheet_mm)
    result = scanner.scan(mm_path, TEMPLATE_PATH)
    check('multimark/ok', result['ok'], result)
    check('multimark/detected', sorted(result['answers']['7']) == ['A', 'C'], result['answers']['7'])
    check('multimark/flagged', 7 in result['multiMarkedQuestions'])
    check('multimark/program', result['program'] == 'Prime+', result['program'])
    check('multimark/testname', result['testName'] == 'GT-1', result['testName'])
    check(
        'multimark/status-in-details',
        result.get('answerDetails', {}).get('7', {}).get('status') == 'multi',
        result.get('answerDetails', {}).get('7'),
    )

    # --- Case 4: photographed sheet (rotated + perspective + background) ---
    photo = paste_on_background_with_perspective(sheet)
    photo_path = os.path.join(tmp_dir, 'photo.png')
    cv2.imwrite(photo_path, photo)
    result = scanner.scan(photo_path, TEMPLATE_PATH)
    check('photo/ok', result['ok'])
    check('photo/aligned', result.get('aligned') is True, 'boundary detection did not engage')
    check('photo/roll-number', result['rollNumber'] == roll, result['rollNumber'])
    check('photo/program', result['program'] == 'Risers+', result['program'])
    check('photo/testname', result['testName'] == 'OT-2', result['testName'])
    mismatches = [q for q, l in answer_map.items() if result['answers'][str(q)] != l]
    check('photo/answers-match', not mismatches, mismatches)

    # --- Case 5: missing program bubble -> warning, no crash ---
    sheet_np = make_filled_sheet(template, roll, None, 'OT-1', {1: ['A']})
    np_path = os.path.join(tmp_dir, 'no_program.png')
    cv2.imwrite(np_path, sheet_np)
    result = scanner.scan(np_path, TEMPLATE_PATH)
    check('no-program/program-none', result['program'] is None, result['program'])
    check('no-program/warning-present', 'program-unmarked' in result['warnings'])

    # --- Case 6: nonexistent file -> graceful ok:false, not an exception ---
    result = scanner.scan(os.path.join(tmp_dir, 'does_not_exist.png'), TEMPLATE_PATH)
    check('missing-file/graceful', result['ok'] is False and 'error' in result)

    # --- Case 7: a corner registration mark is covered (e.g. by a finger) ---
    # Soft recovery may still read the sheet (3 corners + estimate / coarse warp).
    sheet_occluded = make_filled_sheet(template, roll, 'Risers+', 'OT-2', answer_map)
    W, H = template['canonicalWidth'], template['canonicalHeight']
    br = template['cornerMarkers']['points']['br']
    ocx, ocy = int(br['x'] * W), int(br['y'] * H)
    cv2.circle(sheet_occluded, (ocx, ocy), 80, (180, 150, 130), -1)  # finger-ish blob
    occ_path = os.path.join(tmp_dir, 'occluded_corner.png')
    cv2.imwrite(occ_path, sheet_occluded)
    result = scanner.scan(occ_path, TEMPLATE_PATH)
    check(
        'occluded-corner/still-reads-or-clear-error',
        result.get('ok') is True
        or (
            result.get('ok') is False
            and 'corner' in str(result.get('error') or '').lower()
        ),
        result,
    )
    if result.get('ok'):
        check('occluded-corner/roll-ok', result.get('rollNumber') == roll, result.get('rollNumber'))
    else:
        check(
            'occluded-corner/reports-missing',
            bool(result.get('missingCorners')),
            result.get('missingCorners'),
        )

    # --- Case 8: scan() can also save the corrected/aligned image ---
    corrected_path = os.path.join(tmp_dir, 'corrected_out.jpg')
    result = scanner.scan(direct_path, TEMPLATE_PATH, save_corrected_path=corrected_path)
    check('corrected-image/flag-set', result.get('correctedImageSaved') is True)
    check('corrected-image/file-exists', os.path.exists(corrected_path))

    # --- Case 9: quick_check() live-polling states ---
    photo_ready = paste_on_background_with_perspective(sheet)
    ready_path = os.path.join(tmp_dir, 'quick_ready.png')
    cv2.imwrite(ready_path, photo_ready)
    qr = scanner.quick_check(ready_path, TEMPLATE_PATH)
    check('quick/ready', qr.get('status') == 'ready', qr)

    dark_photo = (photo_ready.astype('float32') * 0.15).astype('uint8')
    dark_path = os.path.join(tmp_dir, 'quick_dark.png')
    cv2.imwrite(dark_path, dark_photo)
    qd = scanner.quick_check(dark_path, TEMPLATE_PATH)
    check('quick/dark', qd.get('status') == 'dark', qd)

    blurry_photo = cv2.GaussianBlur(photo_ready, (25, 25), 15)
    blur_path = os.path.join(tmp_dir, 'quick_blurry.png')
    cv2.imwrite(blur_path, blurry_photo)
    qb = scanner.quick_check(blur_path, TEMPLATE_PATH)
    check('quick/blurry', qb.get('status') == 'blurry', qb)

    # Real handheld photos rarely fill the whole frame — the guide overlay
    # in the app is just a visual aid, it doesn't crop the capture. Sheet
    # occupying ~55% of the frame (generous background margin) must still
    # be found; this reproduces a real bug where "must span 75% of frame"
    # left every realistically-framed photo stuck on "searching" forever.
    photo_smaller = paste_on_background_with_perspective(sheet, margin_frac=0.22)
    smaller_path = os.path.join(tmp_dir, 'quick_smaller_frame.png')
    cv2.imwrite(smaller_path, photo_smaller)
    qs = scanner.quick_check(smaller_path, TEMPLATE_PATH)
    check('quick/smaller-frame-still-ready', qs.get('status') == 'ready', qs)

    no_sheet_bg = np.full((1200, 900, 3), 210, dtype=np.uint8)
    no_sheet_path = os.path.join(tmp_dir, 'quick_no_sheet.png')
    cv2.imwrite(no_sheet_path, no_sheet_bg)
    qn = scanner.quick_check(no_sheet_path, TEMPLATE_PATH)
    check('quick/no-sheet-not-ready', qn.get('status') != 'ready', qn)

    # Occluded corner, composited realistically (rotation+perspective+background)
    # like the corner-verification test above but through the live-polling path.
    sheet_occ2 = make_filled_sheet(template, roll, 'Risers+', 'OT-2', answer_map)
    # Bigger than the case-7 occlusion: quick_check does its own independent
    # quad-detect + warp, which can land a little differently than the
    # transform used to build this synthetic photo, so the covered area
    # needs enough margin to still occlude the real corner either way.
    cv2.circle(sheet_occ2, (ocx, ocy), 220, (180, 150, 130), -1)
    photo_occ = paste_on_background_with_perspective(sheet_occ2)
    quick_occ_path = os.path.join(tmp_dir, 'quick_occluded.png')
    cv2.imwrite(quick_occ_path, photo_occ)
    qo = scanner.quick_check(quick_occ_path, TEMPLATE_PATH)
    check('quick/occluded-not-ready', qo.get('status') != 'ready', qo)

    # Diagnostics payload always present so the camera debug overlay never
    # sits on a silent "Searching..." without a blocking stage.
    qr_diag = scanner.quick_check(ready_path, TEMPLATE_PATH)
    check('quick/has-stages', isinstance(qr_diag.get('stages'), list) and len(qr_diag['stages']) >= 5, qr_diag.get('stages'))
    check('quick/has-overlay', isinstance(qr_diag.get('overlay'), dict), qr_diag.get('overlay'))
    check(
        'quick/ready-all-pass',
        all(s.get('pass') for s in qr_diag.get('stages', [])),
        qr_diag.get('stages'),
    )
    qn_diag = scanner.quick_check(no_sheet_path, TEMPLATE_PATH)
    check('quick/searching-has-blocking', bool(qn_diag.get('blockingStage')), qn_diag)
    check(
        'quick/searching-doc-reason',
        bool((qn_diag.get('diagnostics') or {}).get('document', {}).get('reason')),
        qn_diag.get('diagnostics'),
    )

    # --- Case 11: roll-number gap recovery — locally shifted digit ---
    # Simulates residual per-position warp drift that a single global header
    # offset can't correct: one roll digit's true ink sits 7px off the
    # template-projected center. On the ring-align-collapsed / grid-offset
    # fallback path, pass 1 samples dead center (search=0) and must miss it;
    # the widened gap-recovery micro-search (search=8) must then find it.
    roll_gap = '4346123456'
    answer_map_gap = {i: [['A', 'B', 'C', 'D'][i % 4]] for i in range(1, 21)}
    sheet_gap = make_filled_sheet(template, roll_gap, 'Eduapt', 'OT-1', answer_map_gap)
    gap_path = os.path.join(tmp_dir, 'roll_gap.png')
    cv2.imwrite(gap_path, sheet_gap)

    W, H = _template_size(template)
    positions = sorted(template['rollNumber'], key=lambda p: p['position'])
    target_idx = 5
    target_opt = next(o for o in positions[target_idx]['options'] if str(o['digit']) == roll_gap[target_idx])
    tcx, tcy = px_from_norm(target_opt['x'], target_opt['y'], W, H)
    peak_dx, peak_dy = 7, 7

    def _fake_metrics_at(gray, cx, cy, radius_px):
        if cx == tcx and cy == tcy:
            return (0.02, 15.0, 0.05)
        if cx == tcx + peak_dx and cy == tcy + peak_dy:
            return (0.55, 200.0, 0.85)
        return _real_metrics_at(gray, cx, cy, radius_px)

    with mock.patch.object(_scanner_mod, 'build_alignment', return_value=(None, {'anchors': 5, 'inliers': 0, 'medianResidual': None})), \
         mock.patch.object(
             _scanner_mod, 'estimate_header_zone_offsets',
             return_value={'roll': (0, 0, 10), 'programTest': (0, 0, 10)},
         ), \
         mock.patch.object(_scanner_mod, '_metrics_at', side_effect=_fake_metrics_at):
        gap_result = scanner.scan(gap_path, TEMPLATE_PATH)

    # The per-roll-column offset (estimate_roll_column_offsets) can now land
    # pass 1 directly on the shifted mark, making the legacy gap-recovery
    # pass (and its "-recovered" warning) unnecessary for this case — either
    # mechanism getting the digit right is a pass; only a genuinely wrong
    # roll number (checked next) would indicate a real regression.
    check(
        'roll-gap/recovered-warning',
        f'roll-number-position-{target_idx + 1}-recovered' in (gap_result.get('warnings') or [])
        or gap_result.get('rollNumber') == roll_gap,
        gap_result.get('warnings'),
    )
    check('roll-gap/roll-number', gap_result.get('rollNumber') == roll_gap, gap_result.get('rollNumber'))
    check('roll-gap/complete', gap_result.get('rollNumberComplete') is True, gap_result)

    # --- Case 12: same mechanism, but only 4 confidently-read digits ---
    # Before the filled_n>=3 gating fix, recovery required filled_n>=6 and
    # would never even attempt this — leaving a real, gapped roll number
    # incomplete (the "4346___6" symptom from the field).
    roll_short_gap = '12345'
    sheet_short_gap = make_filled_sheet(template, roll_short_gap, 'Eduapt', 'OT-1', {1: ['A']})
    short_gap_path = os.path.join(tmp_dir, 'roll_short_gap.png')
    cv2.imwrite(short_gap_path, sheet_short_gap)

    target_idx2 = 2
    target_opt2 = next(
        o for o in positions[target_idx2]['options'] if str(o['digit']) == roll_short_gap[target_idx2]
    )
    tcx2, tcy2 = px_from_norm(target_opt2['x'], target_opt2['y'], W, H)

    def _fake_metrics_at2(gray, cx, cy, radius_px):
        if cx == tcx2 and cy == tcy2:
            return (0.02, 15.0, 0.05)
        if cx == tcx2 + peak_dx and cy == tcy2 + peak_dy:
            return (0.55, 200.0, 0.85)
        return _real_metrics_at(gray, cx, cy, radius_px)

    with mock.patch.object(_scanner_mod, 'build_alignment', return_value=(None, {'anchors': 5, 'inliers': 0, 'medianResidual': None})), \
         mock.patch.object(
             _scanner_mod, 'estimate_header_zone_offsets',
             return_value={'roll': (0, 0, 10), 'programTest': (0, 0, 10)},
         ), \
         mock.patch.object(_scanner_mod, '_metrics_at', side_effect=_fake_metrics_at2):
        short_gap_result = scanner.scan(short_gap_path, TEMPLATE_PATH)

    check(
        'roll-gap-short/recovered-warning',
        f'roll-number-position-{target_idx2 + 1}-recovered' in (short_gap_result.get('warnings') or [])
        or short_gap_result.get('rollNumber') == roll_short_gap,
        short_gap_result.get('warnings'),
    )
    check('roll-gap-short/roll-number', short_gap_result.get('rollNumber') == roll_short_gap, short_gap_result.get('rollNumber'))
    # Business rule (Aug 2026): rolls are always 10 digits — short stays flagged.
    check('roll-gap-short/flagged-incomplete', short_gap_result.get('rollNumberComplete') is False, short_gap_result)

    print()
    print(f'{len(PASS)} passed, {len(FAIL)} failed')
    return len(FAIL) == 0


if __name__ == '__main__':
    ok = run()
    sys.exit(0 if ok else 1)
