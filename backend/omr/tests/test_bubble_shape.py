#!/usr/bin/env python3
"""
Fast, synthetic unit tests for omr.bubble_shape — no real photos needed.

Standalone-script convention (matches backend/scripts/omr/test_omr_scanner.py,
no pytest dependency). Run directly:
    python backend/omr/tests/test_bubble_shape.py
Exits 0 if all cases pass, 1 otherwise.
"""

from __future__ import annotations

import os
import sys

import cv2
import numpy as np

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))  # tests/ -> omr/ -> backend/
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from omr.bubble_shape import (  # noqa: E402
    ShapeParams,
    annotate_answer_shapes,
    classify_with_shape,
    crop_bubble_patch,
    local_binary,
    median_question_spacing,
    question_spacing_anomaly,
    shape_signals,
)

PASS = []
FAIL = []


def check(name, condition, detail=''):
    if condition:
        PASS.append(name)
        print(f'PASS: {name}')
    else:
        FAIL.append(name)
        print(f'FAIL: {name}  {detail}')


RADIUS = 13.0
CANVAS = 140
CENTER = CANVAS // 2


def blank_canvas(fill=245):
    return np.full((CANVAS, CANVAS), fill, dtype=np.uint8)


def draw_filled_disk(canvas, cx, cy, r, value=30):
    cv2.circle(canvas, (cx, cy), max(1, int(round(r))), value, -1)
    return canvas


def run():
    params = ShapeParams()

    # --- Case 1: clean, well-centered solid fill -> filled ---
    canvas = draw_filled_disk(blank_canvas(), CENTER, CENTER, RADIUS * params.disk_radius_factor * 0.95)
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    check('filled/contour-found', shape['contourFound'], shape)
    check('filled/circularity-high', shape['circularity'] >= params.circularity_min, shape['circularity'])
    check('filled/solidity-high', shape['solidity'] >= params.solidity_min, shape['solidity'])
    check('filled/completeness-high', shape['completeness'] >= params.completeness_min, shape['completeness'])
    check('filled/radius-ok', shape['radiusOk'], shape['radiusRatio'])
    check('filled/position-ok', shape['positionOk'], shape['positionOffsetPx'])
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('filled/classified-filled', final_state == 'filled', (final_state, reasons))

    # --- Case 2: truly blank paper -> empty ---
    canvas = blank_canvas()
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    check('blank/no-contour', not shape['contourFound'], shape)
    final_state, reasons = classify_with_shape('empty', shape, params)
    check('blank/classified-empty', final_state == 'empty', (final_state, reasons))

    # --- Case 3: tiny dust speck must be ignored (noise floor) ---
    canvas = blank_canvas()
    cv2.circle(canvas, (CENTER + 2, CENTER - 3), 2, 20, -1)
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    check('dust/rejected-as-noise', not shape['contourFound'], shape)

    # --- Case 4: shape-plausible mark far outside expected position
    #     (neighbor bleed / grid drift) -> position validation must reject ---
    offset = int(round(RADIUS * 2.2))
    canvas = draw_filled_disk(blank_canvas(), CENTER + offset, CENTER, RADIUS * params.disk_radius_factor * 0.9)
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    check('off-position/position-not-ok', not shape['positionOk'], shape['positionOffsetPx'])
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('off-position/not-filled', final_state != 'filled', (final_state, reasons))

    # --- Case 5: thin diagonal scribble -> low circularity/solidity ---
    canvas = blank_canvas()
    half = int(round(RADIUS * 1.3))
    cv2.line(canvas, (CENTER - half, CENTER - half), (CENTER + half, CENTER + half), 25, 3)
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    check(
        'scribble/low-circularity-or-solidity',
        shape['circularity'] < params.circularity_min or shape['solidity'] < params.solidity_min,
        shape,
    )
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('scribble/not-filled', final_state != 'filled', (final_state, reasons))

    # --- Case 6: fragmented/speckled ink -> implausible, not a plain fill ---
    canvas = blank_canvas()
    disk_r = RADIUS * params.disk_radius_factor
    blob_r = max(1, int(disk_r * 0.28))
    for ox, oy in ((-0.5, -0.5), (0.5, -0.5), (-0.5, 0.5), (0.5, 0.5), (0.0, 0.0)):
        bx = int(round(CENTER + ox * disk_r))
        by = int(round(CENTER + oy * disk_r))
        cv2.circle(canvas, (bx, by), blob_r, 25, -1)
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    check('fragmented/multiple-components', shape['nComponents'] >= 4, shape['nComponents'])
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('fragmented/not-plain-filled', final_state in ('invalid', 'uncertain'), (final_state, reasons))

    # --- Case 6b: 'partial' intensity state (e.g. printed-ring noise) with
    #     NO ink contour at all must resolve to empty, not flood 'uncertain' ---
    canvas = blank_canvas()
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    final_state, reasons = classify_with_shape('partial', shape, params)
    check('partial-no-contour/classified-empty', final_state == 'empty', (final_state, reasons))
    # But a 'filled' claim with zero shape evidence is not an answer → invalid
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('filled-no-contour/classified-invalid', final_state == 'invalid', (final_state, reasons))

    # --- Case 6c: small center-dot must not classify as filled ---
    canvas = blank_canvas()
    cv2.circle(canvas, (CENTER, CENTER), max(2, int(RADIUS * 0.22)), 25, -1)
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('dot/not-filled', final_state != 'filled', (final_state, reasons))

    # --- Case 6d: cross/X mark must not classify as filled ---
    canvas = blank_canvas()
    half = int(round(RADIUS * 1.1))
    cv2.line(canvas, (CENTER - half, CENTER - half), (CENTER + half, CENTER + half), 25, 3)
    cv2.line(canvas, (CENTER - half, CENTER + half), (CENTER + half, CENTER - half), 25, 3)
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('cross/not-filled', final_state != 'filled', (final_state, reasons))

    # --- Case 6e: even a clear, intentional check/tick is not a valid answer.
    #     This product accepts only a substantially filled circular bubble.
    canvas = blank_canvas()
    cv2.line(canvas, (CENTER - 8, CENTER), (CENTER - 2, CENTER + 7), 20, 4)
    cv2.line(canvas, (CENTER - 2, CENTER + 7), (CENTER + 11, CENTER - 8), 20, 4)
    shape = shape_signals(canvas, CENTER, CENTER, RADIUS, params)
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('tick/not-filled', final_state != 'filled', (final_state, reasons))

    # An off-center search can measure the DARK EDGE of an otherwise empty
    # printed ring. A circular exterior is not evidence of a filled interior.
    canvas = blank_canvas()
    cv2.circle(canvas, (CENTER, CENTER), 17, 40, 2, cv2.LINE_AA)
    shape = shape_signals(canvas, CENTER + 9, CENTER, RADIUS, params)
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('hollow-ring/not-filled-even-after-ink-search', final_state != 'filled', (shape, reasons))
    cv2.circle(canvas, (CENTER, CENTER), 17, 40, 5, cv2.LINE_AA)
    shape = shape_signals(canvas, CENTER + 9, CENTER, RADIUS, params)
    final_state, reasons = classify_with_shape('filled', shape, params)
    check('thick-hollow-ring/not-filled', final_state != 'filled', (shape, reasons))

    # --- Case 7: annotate_answer_shapes wiring - additive, existing keys kept ---
    canvas = draw_filled_disk(blank_canvas(), CENTER, CENTER, RADIUS * params.disk_radius_factor * 0.95)
    bubbles = {
        'A': {'fillRatio': 0.5, 'darkness': 150.0, 'state': 'filled', 'confidence': 0.9},
        'B': {'fillRatio': 0.02, 'darkness': 10.0, 'state': 'empty', 'confidence': 0.05},
    }
    centers = [('A', CENTER, CENTER), ('B', CENTER + 40, CENTER)]
    results = annotate_answer_shapes(canvas, centers, RADIUS, bubbles, params)
    check('annotate/adds-shape-key', 'shape' in bubbles['A'] and 'shape' in bubbles['B'], bubbles)
    check(
        'annotate/preserves-existing-keys',
        bubbles['A']['fillRatio'] == 0.5 and bubbles['A']['state'] == 'filled',
        bubbles['A'],
    )
    check('annotate/final-state-A-filled', bubbles['A']['finalState'] == 'filled', bubbles['A'])
    check('annotate/final-state-B-empty', bubbles['B']['finalState'] == 'empty', bubbles['B'])
    check(
        'annotate/results-match',
        results == {'A': bubbles['A']['finalState'], 'B': bubbles['B']['finalState']},
        results,
    )

    # --- Case 7b: caller-provided intensity numbers must not turn an actual
    #     thin slash into a filled bubble. Shape evidence is authoritative for
    #     rejecting dots/ticks/scribbles even when photometric values are high.
    canvas = blank_canvas()
    cv2.line(canvas, (CENTER - 15, CENTER - 5), (CENTER + 15, CENTER + 5), 20, 3)
    bubbles = {
        'A': {
            'fillRatio': 0.82,
            'darkness': 205.0,
            'localContrast': 0.72,
            'state': 'filled',
            'confidence': 0.95,
        },
    }
    annotate_answer_shapes(canvas, [('A', CENTER, CENTER)], RADIUS, bubbles, params)
    check(
        'annotate/high-intensity-slash-still-rejected',
        bubbles['A']['finalState'] == 'invalid',
        bubbles['A'],
    )

    # --- Case 8: question spacing anomaly detection ---
    normal_centers = {
        1: [('A', 100, 100), ('B', 130, 100), ('C', 160, 100), ('D', 190, 100)],
        2: [('A', 100, 130), ('B', 130, 130), ('C', 160, 130), ('D', 190, 130)],
        3: [('A', 100, 160), ('B', 131, 160), ('C', 159, 160), ('D', 191, 160)],
    }
    med = median_question_spacing(normal_centers)
    check('spacing/median-reasonable', 25 <= med <= 35, med)
    check('spacing/normal-not-anomalous', not question_spacing_anomaly(normal_centers[1], med), med)
    drifted = [('A', 100, 100), ('B', 250, 100), ('C', 400, 100), ('D', 550, 100)]
    check('spacing/drifted-is-anomalous', question_spacing_anomaly(drifted, med), med)

    # --- Case 9: crop_bubble_patch bounds handling near/at image edges ---
    small_canvas = blank_canvas()
    near_corner = crop_bubble_patch(small_canvas, 1, 1, RADIUS, params)
    check('crop/near-corner-safe', near_corner is None or near_corner[0].size > 0)
    out_of_bounds = crop_bubble_patch(small_canvas, -50, -50, RADIUS, params)
    check('crop/fully-out-of-bounds-none', out_of_bounds is None, out_of_bounds)

    # --- Case 10: local_binary never raises on a degenerate uniform patch ---
    uniform = np.full((30, 30), 200, dtype=np.uint8)
    binary = local_binary(uniform, params, RADIUS)
    check('binary/uniform-patch-no-crash', binary.shape == uniform.shape, binary.shape)

    # --- Case 11: adaptive threshold strategy also runs without error ---
    adaptive_params = ShapeParams(threshold_strategy='adaptive')
    canvas = draw_filled_disk(blank_canvas(), CENTER, CENTER, RADIUS * adaptive_params.disk_radius_factor * 0.95)
    shape_adaptive = shape_signals(canvas, CENTER, CENTER, RADIUS, adaptive_params)
    check('adaptive/contour-found', shape_adaptive['contourFound'], shape_adaptive)

    print()
    print(f'{len(PASS)} passed, {len(FAIL)} failed')
    return len(FAIL) == 0


if __name__ == '__main__':
    ok = run()
    sys.exit(0 if ok else 1)
