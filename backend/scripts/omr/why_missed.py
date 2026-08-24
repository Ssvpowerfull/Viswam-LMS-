#!/usr/bin/env python3
"""Group every remaining miss/wrong/spurious by the reason the pipeline gave.

Answers 'what is now the biggest single cause of a lost answer', so tuning
targets the dominant failure instead of the most recently noticed one.
"""

from __future__ import annotations

import argparse
import collections
import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

SAMPLES = os.path.join(_HERE, 'real_samples')
TEMPLATE = os.path.join(_HERE, 'omr_template.json')


def _norm(marks):
    return tuple(sorted(str(m).strip().upper() for m in (marks or []) if str(m).strip()))


def _scan(args_tuple):
    sheet_id, path = args_tuple
    from omr.scanner import scan
    try:
        return sheet_id, scan(path, TEMPLATE)
    except Exception as exc:  # noqa: BLE001
        return sheet_id, {'ok': False, 'error': str(exc)}


def main(argv=None) -> int:
    from concurrent.futures import ProcessPoolExecutor

    parser = argparse.ArgumentParser()
    parser.add_argument('--workers', type=int, default=5)
    parser.add_argument('--show', default='missed,wrong,spurious')
    parser.add_argument('--detail', action='store_true', help='one line per failure')
    args = parser.parse_args(argv)
    show = {s.strip() for s in args.show.split(',')}

    with open(os.path.join(SAMPLES, 'manifest.json'), encoding='utf-8') as f:
        manifest = json.load(f)
    with open(os.path.join(SAMPLES, 'ground_truth.json'), encoding='utf-8') as f:
        gt = json.load(f)['sheets']

    targets = [
        (sid, os.path.join(SAMPLES, 'raw', manifest['sheets'][sid]['file']))
        for sid in sorted(gt) if sid in manifest['sheets']
    ]
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        scans = dict(pool.map(_scan, targets))

    buckets = collections.Counter()
    rows = []
    for sheet_id, _ in targets:
        truth = gt[sheet_id]
        ambiguous = {int(q) for q in (truth.get('ambiguousQuestions') or [])}
        result = scans.get(sheet_id) or {}
        answers = result.get('answers') or {}
        details = result.get('answerDetails') or {}
        for q_str, expected_raw in truth['answers'].items():
            qnum = int(q_str)
            if qnum in ambiguous:
                continue
            expected, actual = _norm(expected_raw), _norm(answers.get(q_str))
            if expected == actual:
                continue
            if expected and not actual:
                verdict = 'missed'
            elif actual and not expected:
                verdict = 'spurious'
            else:
                verdict = 'wrong'
            if verdict not in show:
                continue

            detail = details.get(q_str) or {}
            bubbles = detail.get('bubbles') or {}
            # Attribute a miss to the ground-truth option's own verdict.
            focus = expected[0] if expected else (actual[0] if actual else None)
            bubble = bubbles.get(focus) or {}
            reason = ','.join(bubble.get('shapeReasons') or []) or 'no-shape-reason'
            key = '{}/{}/{}->{}'.format(
                verdict, detail.get('status'), bubble.get('state'), bubble.get('finalState'))
            buckets['{:<34} {}'.format(key, reason)] += 1
            rows.append((sheet_id, qnum, verdict, expected, actual, detail.get('status'),
                         bubble.get('state'), bubble.get('finalState'), reason,
                         round(float(bubble.get('darkness') or 0), 1),
                         round(float(bubble.get('fillRatio') or 0), 2),
                         round(float(bubble.get('localContrast') or 0), 2)))

    if args.detail:
        for r in rows:
            print('{} Q{:<3d} {:<8s} exp={:<5s} got={:<5s} status={:<9s} state={:<8s} final={:<9s} '
                  'dark={:6.1f} fill={:4.2f} lc={:4.2f} {}'.format(
                      r[0], r[1], r[2], ','.join(r[3]) or '-', ','.join(r[4]) or '-',
                      str(r[5]), str(r[6]), str(r[7]), r[9], r[10], r[11], r[8]))
        print()
    for key, count in buckets.most_common():
        print('{:4d}  {}'.format(count, key))
    print('\ntotal failures shown: {}'.format(len(rows)))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
