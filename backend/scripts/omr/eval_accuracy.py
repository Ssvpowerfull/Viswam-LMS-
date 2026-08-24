#!/usr/bin/env python3
"""
Accuracy harness for the answer-bubble reader.

Runs scanner.scan() over every labeled sheet in real_samples/ and scores the
per-question verdict against the hand-built ground truth. Reports the failure
modes that matter to a teacher separately:

  MISSED   — ink on the sheet, scanner reported nothing (shows as "Given: -")
  WRONG    — scanner reported a different option set than what is inked
  SPURIOUS — scanner reported a mark on a bubble that is physically blank

Ambiguous questions (flagged during labeling) are excluded from the strict
score and reported on their own line.

  python eval_accuracy.py                 # all labeled sheets
  python eval_accuracy.py --sheets 1,4,7  # a subset
  python eval_accuracy.py --json out.json # machine-readable per-question dump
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


def _norm(marks) -> tuple:
    return tuple(sorted(str(m).strip().upper() for m in (marks or []) if str(m).strip()))


def _scan_one(args_tuple):
    sheet_id, image_path = args_tuple
    # Import inside the worker: cv2 + the engine are expensive to load.
    from omr.scanner import scan

    try:
        result = scan(image_path, TEMPLATE)
    except Exception as exc:  # noqa: BLE001 - one bad sheet must not kill the run
        return sheet_id, {'ok': False, 'error': '{}: {}'.format(type(exc).__name__, exc)}
    return sheet_id, result


def evaluate(sheet_ids=None, workers: int = 4) -> dict:
    with open(os.path.join(SAMPLES, 'manifest.json'), encoding='utf-8') as f:
        manifest = json.load(f)
    with open(os.path.join(SAMPLES, 'ground_truth.json'), encoding='utf-8') as f:
        gt = json.load(f)['sheets']

    targets = []
    for sheet_id in sorted(gt):
        if sheet_ids and sheet_id not in sheet_ids:
            continue
        entry = manifest['sheets'].get(sheet_id)
        if not entry:
            continue
        targets.append((sheet_id, os.path.join(SAMPLES, 'raw', entry['file'])))

    scans = {}
    if workers > 1 and len(targets) > 1:
        with ProcessPoolExecutor(max_workers=workers) as pool:
            for sheet_id, result in pool.map(_scan_one, targets):
                scans[sheet_id] = result
    else:
        for target in targets:
            sheet_id, result = _scan_one(target)
            scans[sheet_id] = result

    per_sheet = {}
    totals = {'graded': 0, 'correct': 0, 'missed': 0, 'wrong': 0, 'spurious': 0, 'ambiguous': 0}
    for sheet_id, _path in targets:
        truth = gt[sheet_id]
        ambiguous = {int(q) for q in (truth.get('ambiguousQuestions') or [])}
        result = scans.get(sheet_id) or {}
        got_answers = result.get('answers') or {}
        details = result.get('answerDetails') or {}

        rows = []
        counts = {'graded': 0, 'correct': 0, 'missed': 0, 'wrong': 0, 'spurious': 0}
        for q_str, expected_raw in truth['answers'].items():
            qnum = int(q_str)
            if qnum in ambiguous:
                continue
            expected = _norm(expected_raw)
            actual = _norm(got_answers.get(q_str))
            counts['graded'] += 1
            if actual == expected:
                counts['correct'] += 1
                continue
            if expected and not actual:
                counts['missed'] += 1
                verdict = 'missed'
            elif actual and not expected:
                counts['spurious'] += 1
                verdict = 'spurious'
            else:
                counts['wrong'] += 1
                verdict = 'wrong'
            rows.append({
                'question': qnum,
                'verdict': verdict,
                'expected': list(expected),
                'actual': list(actual),
                'status': (details.get(q_str) or {}).get('status'),
                'confidence': (details.get(q_str) or {}).get('confidence'),
            })

        per_sheet[sheet_id] = {
            'ok': bool(result.get('ok')),
            'error': result.get('error') or result.get('message'),
            'scanConfidence': result.get('scanConfidence'),
            'counts': counts,
            'accuracy': round(counts['correct'] / counts['graded'], 4) if counts['graded'] else 0.0,
            'failures': sorted(rows, key=lambda r: r['question']),
            'ambiguous': sorted(ambiguous),
        }
        for key in ('graded', 'correct', 'missed', 'wrong', 'spurious'):
            totals[key] += counts[key]
        totals['ambiguous'] += len(ambiguous)

    totals['accuracy'] = round(totals['correct'] / totals['graded'], 4) if totals['graded'] else 0.0
    return {'totals': totals, 'sheets': per_sheet}


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='OMR answer-reading accuracy')
    parser.add_argument('--sheets', default=None, help='comma-separated ids, e.g. 1,4,7')
    parser.add_argument('--workers', type=int, default=4)
    parser.add_argument('--quiet', action='store_true', help='totals only')
    parser.add_argument('--json', default=None, help='write the full per-question report here')
    args = parser.parse_args(argv)

    sheet_ids = None
    if args.sheets:
        sheet_ids = set()
        for piece in args.sheets.split(','):
            piece = piece.strip()
            sheet_ids.add(piece if piece.startswith('sheet_') else 'sheet_{:03d}'.format(int(piece)))

    report = evaluate(sheet_ids, workers=args.workers)

    for sheet_id, sheet in sorted(report['sheets'].items()):
        counts = sheet['counts']
        flag = '' if sheet['ok'] else '  [SCAN FAILED: {}]'.format(sheet['error'])
        print(
            '{}  {:6.2f}%  correct={:3d}/{:3d}  missed={:2d}  wrong={:2d}  spurious={:2d}{}'.format(
                sheet_id, sheet['accuracy'] * 100, counts['correct'], counts['graded'],
                counts['missed'], counts['wrong'], counts['spurious'], flag,
            )
        )
        if args.quiet:
            continue
        for row in sheet['failures']:
            print(
                '    Q{:<3d} {:<8s} expected={:<7s} got={:<7s} status={} conf={}'.format(
                    row['question'], row['verdict'],
                    ','.join(row['expected']) or '-', ','.join(row['actual']) or '-',
                    row['status'], row['confidence'],
                )
            )

    t = report['totals']
    print(
        '\nTOTAL  {:.2f}%  correct={}/{}  missed={}  wrong={}  spurious={}  (ambiguous excluded: {})'.format(
            t['accuracy'] * 100, t['correct'], t['graded'],
            t['missed'], t['wrong'], t['spurious'], t['ambiguous'],
        )
    )

    if args.json:
        with open(args.json, 'w', encoding='utf-8') as f:
            json.dump(report, f, indent=2, sort_keys=True)
        print('wrote {}'.format(args.json))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
