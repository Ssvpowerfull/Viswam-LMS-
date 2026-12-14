#!/usr/bin/env python3
"""
Long-lived warm worker — backend/services/omrWorker.js spawns this ONCE.

Protocol: one JSON object per line on stdin, one JSON object per line on
stdout, matched by "id".
"""

from __future__ import annotations

import json
import os
import sys
import time

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from omr.omr_processor import OmrProcessor  # noqa: E402
from omr.timings import stage_timings  # noqa: E402

_processor = OmrProcessor()
_requests_served = 0  # OMR-05: the first request a worker serves is the cold one


def _handle(request: dict) -> dict:
    global _requests_served
    req_id = request.get('id')
    started = time.perf_counter()
    cold = _requests_served == 0
    _requests_served += 1
    marks: list[tuple[int, float]] = []
    try:
        def progress(percent, stage):
            marks.append((percent, time.perf_counter()))
            print(json.dumps({'id': req_id, 'event': 'progress', 'progress': percent, 'stage': stage}), flush=True)
        mode = request.get('mode') or 'process'
        image_path = request['image_path']
        if mode == 'detect':
            result = _processor.detect_live(image_path)
        else:
            template_path = request['template_path']
            _processor._template_path = template_path
            result = _processor.process(
                image_path,
                template_path,
                manual_quad=request.get('manual_quad'),
                save_corrected_path=request.get('save_corrected_path') or None,
                expected_roll_length=request.get('roll_length'),
                roll_alignment=request.get('roll_alignment') or 'left',
                expected_total_questions=request.get('total_questions'),
                progress_hook=progress,
            )
        result['id'] = req_id
        result['timings'] = stage_timings(started, marks, time.perf_counter(), cold)
        return result
    except Exception as exc:  # noqa: BLE001 - never let a bad request kill the worker
        return {'id': req_id, 'ok': False, 'status': 'error', 'message': str(exc)}


def main() -> int:
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            request = json.loads(line)
        except Exception as exc:  # noqa: BLE001
            print(
                json.dumps({'id': None, 'ok': False, 'status': 'error', 'message': f'bad request JSON: {exc}'}),
                flush=True,
            )
            continue
        print(json.dumps(_handle(request), ensure_ascii=False), flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
