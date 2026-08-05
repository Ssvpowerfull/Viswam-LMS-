#!/usr/bin/env python3
"""
Render a per-bubble debug overlay for one OMR sheet image.

Usage:
    python debug_scan.py <image> [--template PATH] [--out-dir DIR] [--distinguish-invalid]

Runs the full scan() pipeline via its debug_hook (no duplication of scan()'s
own preprocessing/alignment/decision logic), applies answer-bubble shape
validation (backend/omr/bubble_shape.py — answer-bubble scope only, never
touches roll/program/testName), and writes one annotated PNG:
  green circle  = filled
  red circle    = empty / erased
  yellow circle = uncertain (or invalid, unless --distinguish-invalid -> orange)
  blue outline  = detected ink contour
"""

from __future__ import annotations

import argparse
import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(_HERE))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from omr import scan  # noqa: E402
from omr.debug_render import render_debug_sheet  # noqa: E402

DEFAULT_TEMPLATE = os.path.join(_HERE, 'omr_template.json')
DEFAULT_OUT_DIR = os.path.join(_HERE, 'real_samples', '_debug_out')


def main(argv=None):
    parser = argparse.ArgumentParser(description='Render an OMR answer-bubble debug overlay')
    parser.add_argument('image_path')
    parser.add_argument('--template', default=DEFAULT_TEMPLATE)
    parser.add_argument('--out-dir', default=DEFAULT_OUT_DIR)
    parser.add_argument('--distinguish-invalid', action='store_true')
    args = parser.parse_args(argv)

    internals = {}

    def collector(data):
        internals.update(data)

    result = scan(args.image_path, args.template, debug_hook=collector)

    if not internals:
        print(json.dumps({'ok': False, 'error': 'scan did not reach debug_hook', 'scanResult': result}))
        return 1

    # scan() already ran answer-bubble shape validation (backend/omr/scanner.py)
    # before invoking debug_hook, so internals['decisions'][q]['bubbles'][label]
    # already carries 'shape' / 'finalState' — nothing to recompute here.
    base = os.path.splitext(os.path.basename(args.image_path))[0]
    out_path = os.path.join(args.out_dir, f'{base}_debug.png')
    render_debug_sheet(
        internals['warped'],
        internals['question_centers'],
        internals['question_metrics'],
        internals['decisions'],
        internals['radius_px'],
        out_path,
        distinguish_invalid=args.distinguish_invalid,
    )

    print(json.dumps({
        'ok': result.get('ok'),
        'debugImage': out_path,
        'answeredCount': result.get('answeredCount'),
        'multiMarkedQuestions': result.get('multiMarkedQuestions'),
        'uncertain': result.get('uncertain'),
        'warnings': result.get('warnings'),
    }, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
