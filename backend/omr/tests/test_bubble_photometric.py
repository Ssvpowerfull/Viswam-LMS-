#!/usr/bin/env python3
"""Focused regressions for dim fills and tiny-dot rejection."""

from __future__ import annotations

import os
import sys

import cv2
import numpy as np

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
if BACKEND not in sys.path:
    sys.path.insert(0, BACKEND)

from omr.bubble_detector import _metrics_at, header_mark_score  # noqa: E402


def run() -> bool:
    radius = 14.0
    cx = cy = 50

    # Moderately dim paper and a faint, distributed fill.  Absolute pixel
    # levels are intentionally close; local coverage must still see the mark.
    filled = np.full((100, 100), 130, dtype=np.uint8)
    cv2.circle(filled, (cx, cy), 8, 102, -1)
    fr, dark, lc = _metrics_at(filled, cx, cy, radius)
    fill_score = header_mark_score(fr, dark, lc)

    # Same paper with a dark two-pixel dot.  Its darkest pixels are stronger
    # than the faint fill, but its coverage is not a valid OMR selection.
    dotted = np.full((100, 100), 130, dtype=np.uint8)
    cv2.circle(dotted, (cx, cy), 2, 15, -1)
    dfr, ddark, dlc = _metrics_at(dotted, cx, cy, radius)
    dot_score = header_mark_score(dfr, ddark, dlc)

    checks = [
        ('dim-fill/coverage-detected', fr >= 0.22),
        ('dim-fill/header-accepted', fill_score > 0.0),
        ('tiny-dot/coverage-small', dfr < 0.16),
        ('tiny-dot/header-rejected', dot_score == 0.0),
    ]
    failed = []
    for name, ok in checks:
        print(('PASS' if ok else 'FAIL') + ': ' + name)
        if not ok:
            failed.append(name)
    print(f'\n{len(checks) - len(failed)} passed, {len(failed)} failed')
    return not failed


if __name__ == '__main__':
    raise SystemExit(0 if run() else 1)
