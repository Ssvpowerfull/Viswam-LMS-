#!/usr/bin/env python3
"""
CLI entrypoint for the Viswam OMR scanner (Node spawns this file).

Implementation lives in the enterprise package: backend/omr/
  aruco / preprocess / detector / bubble_detector / confidence /
  quality / grader / scanner

Always prints exactly one JSON object to stdout.
"""

from __future__ import annotations

import json
import os
import sys

# Allow `import omr` whether cwd is scripts/omr, backend/, or repo root.
_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from omr import (  # noqa: E402
    MIN_SCAN_CONFIDENCE,
    ROLL_NUMBER_REJECT_ERROR,
    WARP_VERIFICATION_ERROR,
    load_template,
    pick_winner,
    quick_check,
    read_image_any,
    scan,
)
from omr.camera_pipeline import prepare_camera_sheet  # noqa: E402
from omr.confidence import pick_single  # noqa: E402

DEFAULT_TEMPLATE = os.path.join(_HERE, 'omr_template.json')

# Re-exports used by test_omr_scanner.py
__all__ = [
    'scan',
    'quick_check',
    'load_template',
    'read_image_any',
    'pick_winner',
    'pick_single',
    'MIN_SCAN_CONFIDENCE',
    'ROLL_NUMBER_REJECT_ERROR',
    'WARP_VERIFICATION_ERROR',
    'DEFAULT_TEMPLATE',
]


def main(argv=None):
    import argparse

    parser = argparse.ArgumentParser(description='OMR bubble-sheet scanner')
    parser.add_argument('image_path')
    parser.add_argument('--template', default=DEFAULT_TEMPLATE)
    parser.add_argument(
        '--mode',
        choices=['full', 'quick', 'peek', 'camera-prep'],
        default='full',
    )
    parser.add_argument('--save-corrected', default=None)
    args = parser.parse_args(argv)

    if args.mode == 'peek':
        # Live framing loop: never persists a crop (thrown-away frames), so
        # --save-corrected is intentionally ignored here.
        result = quick_check(
            args.image_path,
            args.template,
            save_corrected_path=None,
            persist_crop=False,
        )
    elif args.mode == 'quick':
        result = quick_check(
            args.image_path,
            args.template,
            save_corrected_path=args.save_corrected,
        )
    elif args.mode == 'camera-prep':
        # Camera capture only — produce Adobe-Scan JPEG for the existing
        # upload scan() pipeline. Gallery/upload never uses this mode.
        if not args.save_corrected:
            result = {
                'ok': False,
                'error': 'camera-prep requires --save-corrected',
                'status': 'error',
            }
        else:
            result = prepare_camera_sheet(
                args.image_path,
                args.template,
                args.save_corrected,
                require_corners=True,
            )
    else:
        result = scan(args.image_path, args.template, save_corrected_path=args.save_corrected)

    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
