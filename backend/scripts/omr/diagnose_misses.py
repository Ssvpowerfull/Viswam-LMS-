#!/usr/bin/env python3
"""
Diagnostic: for every question the scanner reported blank but ground truth
says is inked, is the sampled centre in the WRONG PLACE, or is the mark
simply too faint at the RIGHT place?

For each miss we sample the ground-truth option's bubble at the centre the
scanner used, then sweep a wide neighbourhood for the darkest disk. A large
displacement to a much darker disk means alignment drift; a small
displacement with low darkness everywhere means a faint mark / threshold
problem.
"""

from __future__ import annotations

import argparse
import json
import os
import sys

import numpy as np

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from omr.bubble_detector import _metrics_at  # noqa: E402
from omr.scanner import scan  # noqa: E402

SAMPLES = os.path.join(_HERE, 'real_samples')
TEMPLATE = os.path.join(_HERE, 'omr_template.json')


def _sweep(gray, cx, cy, radius_px, span, step=2):
    best = (0.0, 0, 0, 0.0, 0.0)
    for dy in range(-span, span + 1, step):
        for dx in range(-span, span + 1, step):
            fr, d, lc = _metrics_at(gray, cx + dx, cy + dy, radius_px)
            if d > best[0]:
                best = (d, dx, dy, fr, lc)
    return best


def run(sheet_id: str, span: int) -> None:
    with open(os.path.join(SAMPLES, 'manifest.json'), encoding='utf-8') as f:
        manifest = json.load(f)
    with open(os.path.join(SAMPLES, 'ground_truth.json'), encoding='utf-8') as f:
        gt = json.load(f)['sheets'][sheet_id]

    image_path = os.path.join(SAMPLES, 'raw', manifest['sheets'][sheet_id]['file'])
    captured = {}
    result = scan(image_path, TEMPLATE, debug_hook=lambda payload: captured.update(payload))
    if not captured:
        print('no debug payload (scan failed: {})'.format(result.get('error')))
        return

    gray = captured['gray']
    radius_px = captured['radius_px']
    centers = captured['question_centers']
    threshold = captured['threshold']
    answers = result.get('answers') or {}

    print('{}  threshold={:.1f} radius={:.1f} gray={}x{}'.format(
        sheet_id, threshold, radius_px, gray.shape[1], gray.shape[0]))
    print('{:<5} {:<4} {:>7} {:>6} {:>6} | best-in-sweep: {:>7} {:>7} {:>6} {:>6}'.format(
        'Q', 'opt', 'dark', 'fill', 'lc', 'dark', 'shift', 'fill', 'lc'))

    drift_rows = []
    for q_str, expected in sorted(gt['answers'].items(), key=lambda kv: int(kv[0])):
        if not expected:
            continue
        qnum = int(q_str)
        if answers.get(q_str):
            continue  # scanner found something; not a miss
        want = str(expected[0]).upper()
        spot = next((c for c in centers.get(qnum, []) if c[0] == want), None)
        if spot is None:
            continue
        _label, cx, cy = spot
        fr, d, lc = _metrics_at(gray, cx, cy, radius_px)
        bd, bdx, bdy, bfr, blc = _sweep(gray, cx, cy, radius_px, span)
        dist = float(np.hypot(bdx, bdy))
        drift_rows.append((qnum, bdx, bdy, d, bd, dist))
        print('Q{:<4d} {:<4} {:7.1f} {:6.2f} {:6.2f} | {:15.1f} {:>7} {:6.2f} {:6.2f}'.format(
            qnum, want, d, fr, lc, bd, '{:+d},{:+d}'.format(bdx, bdy), bfr, blc))

    if drift_rows:
        dists = [r[5] for r in drift_rows]
        gains = [r[4] - r[3] for r in drift_rows]
        print('\nmisses={}  median shift={:.1f}px  median darkness gain={:.1f}'.format(
            len(drift_rows), float(np.median(dists)), float(np.median(gains))))
        dxs = [r[1] for r in drift_rows]
        dys = [r[2] for r in drift_rows]
        print('median shift vector = ({:+.1f}, {:+.1f})px'.format(
            float(np.median(dxs)), float(np.median(dys))))


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument('sheets', help='comma-separated, e.g. 3,6,9')
    parser.add_argument('--span', type=int, default=45)
    args = parser.parse_args(argv)
    for piece in args.sheets.split(','):
        piece = piece.strip()
        sheet_id = piece if piece.startswith('sheet_') else 'sheet_{:03d}'.format(int(piece))
        run(sheet_id, args.span)
        print()
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
