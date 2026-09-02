"""Compare only manually verified fields; never assume blank unlabeled rows."""
import json
from pathlib import Path
import sys

truth = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))['photos']
results = Path(sys.argv[2])
checked, failures = 0, []
for prefix, expected in truth.items():
    paths = list(results.glob(f'{prefix}*/result.json'))
    if len(paths) != 1:
        failures.append(f'{prefix}: missing/ambiguous result file')
        continue
    actual = json.loads(paths[0].read_text(encoding='utf-8'))
    for field in ('rollNumber', 'program', 'testName'):
        if field not in expected:
            continue
        checked += 1
        if actual.get(field) != expected[field]:
            failures.append(f'{prefix}/{field}: expected {expected[field]!r}, got {actual.get(field)!r}')
    answers = dict(expected.get('answers', {}))
    if 'answers80' in expected:
        marks = expected['answers80'].split()
        assert len(marks) == 80, f'{prefix}: expected 80 manual labels, got {len(marks)}'
        answers.update({str(i): list(mark) if mark != '.' else [] for i, mark in enumerate(marks, 1)})
    for question, expected_marks in answers.items():
        checked += 1
        marks = actual.get('answers', {}).get(question)
        if marks is None or sorted(marks) != sorted(expected_marks):
            failures.append(f'{prefix}/Q{question}: expected {expected_marks}, got {marks}')
print(f'{checked} independently labeled comparisons; {len(failures)} failures')
for failure in failures:
    print(failure)
raise SystemExit(bool(failures))
