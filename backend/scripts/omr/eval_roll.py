#!/usr/bin/env python3
"""
Accuracy harness for roll-number reading.

Scores the decoded roll against the hand-read ground truth in real_samples/,
and separates the two failure modes, which cost a teacher very differently:

  BLANK — nothing read; the teacher is asked to type it (annoying, but safe)
  WRONG — a roll was read, and it is not the one on the sheet (dangerous: the
          paper is filed against another student, usually at high confidence)

Also reports how many digit positions get flagged 'unclear' to the teacher,
since a banner that fires on every sheet is one nobody reads.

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


def _scan_one(args_tuple):
    sheet_id, image_path = args_tuple
    from omr.scanner import scan

    try:
        return sheet_id, scan(image_path, TEMPLATE)
    except Exception as exc:  # noqa: BLE001
        return sheet_id, {'ok': False, 'error': '{}: {}'.format(type(exc).__name__, exc)}


def evaluate(workers: int = 5) -> dict:
    with open(os.path.join(SAMPLES, 'manifest.json'), encoding='utf-8') as f:
        manifest = json.load(f)
    with open(os.path.join(SAMPLES, 'ground_truth.json'), encoding='utf-8') as f:
        gt = json.load(f)['sheets']

    targets = [
        (sid, os.path.join(SAMPLES, 'raw', manifest['sheets'][sid]['file']))
        for sid in sorted(gt)
        if sid in manifest['sheets'] and gt[sid].get('rollNumber')
    ]
    with ProcessPoolExecutor(max_workers=workers) as pool:
        scans = dict(pool.map(_scan_one, targets))

    rows = []
    totals = {'sheets': 0, 'correct': 0, 'blank': 0, 'wrong': 0, 'flagged_positions': 0}
    for sheet_id, _path in targets:
        expected = str(gt[sheet_id]['rollNumber']).strip()
        result = scans.get(sheet_id) or {}
        actual = str(result.get('rollNumber') or '').strip()
        digits = result.get('rollNumberDigits') or []
        flagged = [d['position'] for d in digits if d.get('status') != 'confident']

        if actual == expected:
            verdict = 'correct'
        elif not actual:
            verdict = 'blank'
        else:
            verdict = 'wrong'
        totals['sheets'] += 1
        totals['correct' if verdict == 'correct' else verdict] += 1
        totals['flagged_positions'] += len(flagged)
        rows.append({
            'sheet': sheet_id,
            'expected': expected,
            'actual': actual,
            'verdict': verdict,
            'confidence': result.get('rollNumberConfidence'),
            'complete': result.get('rollNumberComplete'),
            'flagged': flagged,
        })

    totals['accuracy'] = round(totals['correct'] / totals['sheets'], 4) if totals['sheets'] else 0.0
    return {'totals': totals, 'rows': rows}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='OMR roll-number accuracy')
    parser.add_argument('--workers', type=int, default=5)
    args = parser.parse_args(argv)

    report = evaluate(workers=args.workers)
    for row in report['rows']:
        mark = {'correct': 'ok  ', 'blank': 'BLANK', 'wrong': 'WRONG'}[row['verdict']]
        print(
            '{}  {}  expected={:<12s} got={:<12s} conf={:<6} complete={:<5} flagged={}'.format(
                row['sheet'], mark, row['expected'], row['actual'] or '-',
                row['confidence'], str(row['complete']),
                ','.join(str(p) for p in row['flagged']) or '-',
            )
        )
    t = report['totals']
    print(
        '\nTOTAL  {:.0f}%  correct={}/{}  blank={}  wrong={}  '
        'digit positions flagged unclear to the teacher: {}'.format(
            t['accuracy'] * 100, t['correct'], t['sheets'], t['blank'], t['wrong'],
            t['flagged_positions'],
        )
    )
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
