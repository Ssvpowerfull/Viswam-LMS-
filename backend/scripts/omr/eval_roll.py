#!/usr/bin/env python3
"""
Accuracy harness for roll-number reading.

Scores the decoded per-column digits against hand-read ground truth and
separates the failure modes, which cost a teacher very differently:

  BLANK — nothing read; the teacher is asked to type it (annoying, but safe)
  WRONG — a roll was read and it is not the one on the sheet (dangerous: the
          paper is filed against another student, usually at high confidence)
  SHORT — some columns read correctly, others came back unmarked

Ground truth is the 10-column PATTERN of what is physically inked, '_' for a
column the student left blank — not the digits handwritten in the boxes above
the grid. The two differ in practice: on one sheet the student wrote 0 in the
third box and never shaded the bubble, so '22_0032569' is the correct read and
a scanner that returned '2200032569' would be inventing a digit.

Two sources are scored together:
  real_samples/  — the labelled dataset (short, right-aligned rolls)
  extra_roll_samples.json — long rolls captured from uploads/, which is where
  the interior-gap failures actually show up

  python eval_roll.py
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

SAMPLES = os.path.join(_HERE, 'real_samples')
TEMPLATE = os.path.join(_HERE, 'omr_template.json')
EXTRA = os.path.join(_HERE, 'extra_roll_samples.json')


def _scan_one(args_tuple):
    label, image_path = args_tuple
    from omr.scanner import scan

    try:
        return label, scan(image_path, TEMPLATE)
    except Exception as exc:  # noqa: BLE001
        return label, {'ok': False, 'error': '{}: {}'.format(type(exc).__name__, exc)}


def _targets() -> list[tuple[str, str, str]]:
    """(label, image_path, expected 10-column pattern)."""
    out = []
    with open(os.path.join(SAMPLES, 'manifest.json'), encoding='utf-8') as f:
        manifest = json.load(f)
    with open(os.path.join(SAMPLES, 'ground_truth.json'), encoding='utf-8') as f:
        gt = json.load(f)['sheets']
    for sid in sorted(gt):
        roll = str(gt[sid].get('rollNumber') or '')
        if not roll or sid not in manifest['sheets']:
            continue
        # Dataset rolls are right-aligned on the 10-column grid.
        out.append((sid, os.path.join(SAMPLES, 'raw', manifest['sheets'][sid]['file']),
                    roll.rjust(10, '_')))
    if os.path.exists(EXTRA):
        with open(EXTRA, encoding='utf-8') as f:
            extra = json.load(f)
        for name, entry in sorted(extra.get('sheets', {}).items()):
            path = os.path.join(_BACKEND, entry['file'])
            if os.path.exists(path):
                out.append((name, path, entry['pattern']))
    return out


def evaluate(workers: int = 5) -> dict:
    targets = _targets()
    with ProcessPoolExecutor(max_workers=workers) as pool:
        scans = dict(pool.map(_scan_one, [(t[0], t[1]) for t in targets]))

    rows = []
    totals = {'sheets': 0, 'exact': 0, 'columns': 0, 'columns_right': 0,
              'blank': 0, 'wrong': 0, 'short': 0, 'flagged': 0}
    for label, _path, expected in targets:
        result = scans.get(label) or {}
        digits = result.get('rollNumberDigits') or []
        got = ''.join((d.get('digit') or '_') for d in digits).ljust(10, '_')[:10]
        flagged = [d['position'] for d in digits if d.get('status') != 'confident']

        right = sum(1 for a, b in zip(got, expected) if a == b)
        totals['sheets'] += 1
        totals['columns'] += 10
        totals['columns_right'] += right
        totals['flagged'] += len(flagged)
        if got == expected:
            verdict = 'exact'
            totals['exact'] += 1
        elif got.strip('_') == '':
            verdict = 'BLANK'
            totals['blank'] += 1
        elif any(a != '_' and b != '_' and a != b for a, b in zip(got, expected)):
            verdict = 'WRONG'
            totals['wrong'] += 1
        else:
            verdict = 'short'
            totals['short'] += 1
        rows.append({
            'sheet': label, 'expected': expected, 'got': got, 'verdict': verdict,
            'columnsRight': right, 'rollNumber': result.get('rollNumber'),
            'complete': result.get('rollNumberComplete'), 'flagged': flagged,
        })

    totals['sheetAccuracy'] = round(totals['exact'] / totals['sheets'], 4) if totals['sheets'] else 0.0
    totals['columnAccuracy'] = (
        round(totals['columns_right'] / totals['columns'], 4) if totals['columns'] else 0.0
    )
    return {'totals': totals, 'rows': rows}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='OMR roll-number accuracy')
    parser.add_argument('--workers', type=int, default=5)
    args = parser.parse_args(argv)

    report = evaluate(workers=args.workers)
    for row in report['rows']:
        print(
            '{:<14} {:<6} expected={} got={}  {:2d}/10 cols  roll={:<12} complete={}'.format(
                row['sheet'], row['verdict'], row['expected'], row['got'],
                row['columnsRight'], repr(row['rollNumber']), row['complete'],
            )
        )
    t = report['totals']
    print(
        '\nTOTAL  sheets exact {}/{} ({:.0f}%)   columns {}/{} ({:.1f}%)'
        '   blank={} wrong={} short={}   digit positions flagged: {}'.format(
            t['exact'], t['sheets'], t['sheetAccuracy'] * 100,
            t['columns_right'], t['columns'], t['columnAccuracy'] * 100,
            t['blank'], t['wrong'], t['short'], t['flagged'],
        )
    )
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
