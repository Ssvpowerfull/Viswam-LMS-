#!/usr/bin/env python3
"""
Fast unit tests for omr.debug_render — tiny synthetic canvas, no real photos.

Standalone-script convention. Run directly:
    python backend/omr/tests/test_debug_render.py
"""

from __future__ import annotations

import os
import sys
import tempfile

import numpy as np

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from omr.debug_render import render_debug_sheet  # noqa: E402

PASS = []
FAIL = []


def check(name, condition, detail=''):
    if condition:
        PASS.append(name)
        print(f'PASS: {name}')
    else:
        FAIL.append(name)
        print(f'FAIL: {name}  {detail}')


def run():
    canvas = np.full((300, 300, 3), 250, dtype=np.uint8)
    radius_px = 13.0

    question_centers = {
        1: [('A', 60, 60), ('B', 100, 60), ('C', 140, 60), ('D', 180, 60)],
        2: [('A', 60, 100), ('B', 100, 100), ('C', 140, 100), ('D', 180, 100)],
    }
    question_metrics = {
        1: [('A', 0.5, 150.0, 0.4), ('B', 0.02, 10.0, 0.01), ('C', 0.03, 12.0, 0.01), ('D', 0.02, 9.0, 0.0)],
        2: [('A', 0.05, 15.0, 0.05), ('B', 0.05, 14.0, 0.05), ('C', 0.05, 16.0, 0.05), ('D', 0.05, 13.0, 0.05)],
    }
    decisions = {
        1: {
            'status': 'answered',
            'confidence': 0.9,
            'bubbles': {
                'A': {'state': 'filled', 'finalState': 'filled', 'confidence': 0.9, 'fillRatio': 0.5,
                      'shape': {'shapeScore': 0.8, 'contourGlobal': [[50, 50], [70, 50], [70, 70], [50, 70]]}},
                'B': {'state': 'empty', 'finalState': 'empty', 'confidence': 0.05, 'fillRatio': 0.02},
                'C': {'state': 'empty', 'finalState': 'empty', 'confidence': 0.05, 'fillRatio': 0.03},
                'D': {'state': 'empty', 'finalState': 'empty', 'confidence': 0.05, 'fillRatio': 0.02},
            },
        },
        2: {
            'status': 'uncertain',
            'confidence': 0.5,
            'bubbles': {
                'A': {'state': 'partial', 'finalState': 'uncertain', 'confidence': 0.5, 'fillRatio': 0.2},
                'B': {'state': 'partial', 'finalState': 'invalid', 'confidence': 0.4, 'fillRatio': 0.18},
                'C': {'state': 'empty', 'finalState': 'empty', 'confidence': 0.05, 'fillRatio': 0.03},
                'D': {'state': 'empty', 'finalState': 'empty', 'confidence': 0.05, 'fillRatio': 0.02},
            },
        },
    }

    with tempfile.TemporaryDirectory() as tmp_dir:
        out_path = os.path.join(tmp_dir, 'nested', 'debug.png')
        original = canvas.copy()
        returned = render_debug_sheet(
            canvas, question_centers, question_metrics, decisions, radius_px, out_path,
        )
        check('render/returns-out-path', returned == out_path, returned)
        check('render/file-written', os.path.exists(out_path), out_path)
        check('render/creates-nested-dir', os.path.isdir(os.path.dirname(out_path)))
        check('render/does-not-mutate-input', np.array_equal(canvas, original), 'canvas was mutated')

        import cv2
        written = cv2.imread(out_path)
        check('render/output-readable', written is not None)
        check('render/output-not-blank', written is not None and not np.array_equal(written, original))

        # invalid state renders distinctly when requested (orange != yellow)
        out_path2 = os.path.join(tmp_dir, 'distinct.png')
        render_debug_sheet(
            canvas, question_centers, question_metrics, decisions, radius_px, out_path2,
            distinguish_invalid=True,
        )
        default_img = cv2.imread(out_path)
        distinct_img = cv2.imread(out_path2)
        check(
            'render/distinguish-invalid-changes-output',
            default_img is not None and distinct_img is not None and not np.array_equal(default_img, distinct_img),
        )

        # missing/empty inputs must not raise
        empty_out = os.path.join(tmp_dir, 'empty.png')
        render_debug_sheet(canvas, {}, {}, {}, radius_px, empty_out)
        check('render/empty-inputs-no-crash', os.path.exists(empty_out))

    print()
    print(f'{len(PASS)} passed, {len(FAIL)} failed')
    return len(FAIL) == 0


if __name__ == '__main__':
    ok = run()
    sys.exit(0 if ok else 1)
