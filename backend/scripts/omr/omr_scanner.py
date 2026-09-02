#!/usr/bin/env python3
"""
CLI entrypoint for the Viswam OMR scanner (Node spawns this file).

- detect: cheap live framing (DocumentDetector)
- process: production-tuned scanner.scan() (ring/grid align) — same for
  camera captures and gallery uploads.

Always prints exactly one JSON object to stdout.
"""

from __future__ import annotations

import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from omr.omr_processor import OmrProcessor  # noqa: E402

DEFAULT_TEMPLATE = os.path.join(_HERE, 'omr_template.json')


def _parse_manual_quad(raw: str | None) -> list[list[float]] | None:
    """'x1,y1,x2,y2,x3,y3,x4,y4' (normalized 0..1) -> [[x1,y1],...]."""
    if not raw:
        return None
    nums = [float(v) for v in raw.split(',')]
    if len(nums) != 8:
        raise ValueError('expected 8 numbers (x1,y1,x2,y2,x3,y3,x4,y4)')
    return [[nums[i], nums[i + 1]] for i in range(0, 8, 2)]


def main(argv=None) -> int:
    import argparse

    parser = argparse.ArgumentParser(description='OMR document scanner')
    parser.add_argument('image_path')
    parser.add_argument('--template', default=DEFAULT_TEMPLATE)
    parser.add_argument(
        '--mode',
        choices=['detect', 'process'],
        default='process',
        help="'detect': cheap live-loop check, no file writes. "
             "'process': full tuned pipeline (camera and gallery identical).",
    )
    parser.add_argument(
        '--manual-quad',
        default=None,
        help='process only: "x1,y1,x2,y2,x3,y3,x4,y4" normalized corners (tl,tr,br,bl).',
    )
    parser.add_argument('--save-corrected', default=None)
    parser.add_argument('--roll-length', type=int, default=None)
    parser.add_argument('--roll-alignment', choices=['left', 'right'], default='left')
    parser.add_argument('--total-questions', type=int, default=None)
    args = parser.parse_args(argv)

    processor = OmrProcessor()
    processor._template_path = args.template

    if args.mode == 'detect':
        result = processor.detect_live(args.image_path)
    else:
        try:
            manual_quad = _parse_manual_quad(args.manual_quad)
        except Exception as exc:
            result = {'ok': False, 'status': 'error', 'message': f'Invalid --manual-quad: {exc}'}
            print(json.dumps(result))
            return 0
        result = processor.process(
            args.image_path,
            args.template,
            manual_quad=manual_quad,
            save_corrected_path=args.save_corrected,
            expected_roll_length=args.roll_length,
            roll_alignment=args.roll_alignment,
            expected_total_questions=args.total_questions,
        )

    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
