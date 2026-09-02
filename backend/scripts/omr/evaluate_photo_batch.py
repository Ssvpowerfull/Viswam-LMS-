"""Run real photographs without treating scanner output as ground truth."""
from __future__ import annotations

import argparse
from concurrent.futures import ProcessPoolExecutor
import json
from pathlib import Path
import sys
import time

BACKEND = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(BACKEND))


def evaluate(job):
    filename, output, alignment = job
    from omr.scanner import scan
    image = Path(filename)
    folder = Path(output) / image.stem
    folder.mkdir(parents=True, exist_ok=True)
    started = time.perf_counter()
    try:
        result = scan(str(image), str(BACKEND / 'scripts/omr/omr_template.json'),
                      save_corrected_path=str(folder / 'corrected.jpg'),
                      expected_total_questions=80, roll_alignment=alignment)
    except Exception as exc:
        result = {'ok': False, 'error': str(exc)}
    result['evaluationSeconds'] = round(time.perf_counter() - started, 3)
    (folder / 'result.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
    return {'file': image.name, **{k: result.get(k) for k in (
        'ok', 'error', 'rollNumber', 'rollNumberComplete', 'program', 'testName',
        'answeredCount', 'uncertain', 'warnings', 'scanConfidence')}}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('input', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--workers', type=int, default=2)
    parser.add_argument('--limit', type=int)
    parser.add_argument('--roll-alignment', choices=['left', 'right'], default='right')
    args = parser.parse_args()
    # Exported WhatsApp filenames, not diagnostic crops from earlier runs.
    images = sorted(args.input.glob('*-PHOTO-*.jpg')) or sorted(args.input.glob('*.jpg'))
    if args.limit:
        images = images[:args.limit]
    args.output.mkdir(parents=True, exist_ok=True)
    jobs = [(str(p), str(args.output), args.roll_alignment) for p in images]
    rows = []
    with ProcessPoolExecutor(max_workers=args.workers) as pool:
        for row in pool.map(evaluate, jobs):
            rows.append(row)
            print(json.dumps(row), flush=True)
            (args.output / 'summary.json').write_text(json.dumps(rows, indent=2), encoding='utf-8')
    print(f'Evaluated {len(rows)} photos. Results are predictions, NOT verified accuracy.')


if __name__ == '__main__':
    main()
