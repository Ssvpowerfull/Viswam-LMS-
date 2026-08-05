"""
Ground-truth persistence for the real-photo answer-bubble dataset.

'Ground truth' here means what is physically inked on the sheet — there is
no answer key for this dataset; nothing here is about grading correctness.
Built by visual inspection (see gt_session.py), one sheet at a time, saved
atomically after every sheet so an interrupted session resumes cleanly.
"""

from __future__ import annotations

import datetime
import json
import os

SCHEMA_VERSION = 1


def load_ground_truth(path: str) -> dict:
    if not os.path.exists(path):
        return {'schemaVersion': SCHEMA_VERSION, 'sheets': {}}
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def save_ground_truth(path: str, gt: dict) -> None:
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    tmp_path = f'{path}.tmp'
    with open(tmp_path, 'w', encoding='utf-8') as f:
        json.dump(gt, f, indent=2, sort_keys=True)
    os.replace(tmp_path, path)


def record_sheet(
    gt: dict,
    sheet_id: str,
    answers: dict,
    ambiguous_questions: list[int] | None = None,
    reviewer: str = 'claude-visual',
    notes: str = '',
) -> dict:
    """answers: {question_number: [letters]} — physically-inked marks, empty
    list for an unmarked question. ambiguous_questions: marks even careful
    visual inspection can't confidently call — excluded from strict accuracy
    scoring later, reported separately, never guessed into the 'truth'."""
    gt.setdefault('schemaVersion', SCHEMA_VERSION)
    gt.setdefault('sheets', {})
    gt['sheets'][sheet_id] = {
        'answers': {str(k): list(v) for k, v in answers.items()},
        'ambiguousQuestions': sorted(int(q) for q in (ambiguous_questions or [])),
        'reviewedAt': datetime.datetime.now().astimezone().isoformat(timespec='seconds'),
        'reviewer': reviewer,
        'notes': notes,
    }
    return gt


def is_reviewed(gt: dict, sheet_id: str) -> bool:
    return sheet_id in gt.get('sheets', {})


def pending_sheets(gt: dict, all_sheet_ids: list[str]) -> list[str]:
    return [sid for sid in all_sheet_ids if not is_reviewed(gt, sid)]


def main(argv=None):
    """CLI so a sheet's ground truth can be recorded/appended without writing
    an inline script each time:
        python ground_truth.py --gt PATH --sheet sheet_001 \
            --answers-json '{"1":["A"],"2":[],"3":["B","C"]}' \
            --ambiguous 17,42 --notes "faint pencil throughout"
    """
    import argparse

    parser = argparse.ArgumentParser(description='Record one sheet into ground_truth.json')
    parser.add_argument('--gt', required=True)
    parser.add_argument('--sheet', required=True)
    parser.add_argument('--answers-json', required=True, help='JSON object: {"1":["A"],"2":[],...}')
    parser.add_argument('--ambiguous', default='', help='comma-separated question numbers')
    parser.add_argument('--reviewer', default='claude-visual')
    parser.add_argument('--notes', default='')
    args = parser.parse_args(argv)

    answers = json.loads(args.answers_json)
    ambiguous = [int(x) for x in args.ambiguous.split(',') if x.strip()]

    gt = load_ground_truth(args.gt)
    record_sheet(gt, args.sheet, answers, ambiguous, args.reviewer, args.notes)
    save_ground_truth(args.gt, gt)

    print(json.dumps({
        'sheet': args.sheet,
        'totalReviewed': len(gt['sheets']),
        'answeredQuestions': len([q for q, a in answers.items() if a]),
        'ambiguousCount': len(ambiguous),
    }, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
