#!/usr/bin/env python3
"""
Long-lived warm worker for OMR quick_check requests.

backend/services/omrWorker.js spawns this ONCE and keeps it alive, instead of
Node cold-spawning omr_scanner.py per request (which pays Python interpreter
+ cv2/numpy/omr-package import cost on every single call). This process pays
that cost once at startup, then answers requests fast.

Protocol: one JSON object per line on stdin, one JSON object per line on
stdout, matched by "id". A malformed or failing request replies with
{id, ok:false, ...} and the loop keeps running — a single bad frame must
never kill the worker (mirrors the "never throws" contract every OMR service
function in this repo already follows).
"""

from __future__ import annotations

import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from omr import quick_check  # noqa: E402


def _handle(request: dict) -> dict:
    req_id = request.get('id')
    try:
        image_path = request['image_path']
        template_path = request['template_path']
        mode = request.get('mode') or 'quick'
        # 'peek' (live framing loop) never persists a crop — thrown-away
        # frames don't need JPEG-encode + disk I/O.
        if mode == 'peek':
            save_corrected_path = None
            persist_crop = False
        else:
            save_corrected_path = request.get('save_corrected_path') or None
            persist_crop = True
        result = quick_check(
            image_path, template_path,
            save_corrected_path=save_corrected_path, persist_crop=persist_crop,
        )
        result['id'] = req_id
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
        response = _handle(request)
        print(json.dumps(response, ensure_ascii=False), flush=True)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
