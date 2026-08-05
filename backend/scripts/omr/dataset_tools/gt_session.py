#!/usr/bin/env python3
"""
Resumable ground-truthing session driver.

For every sheet in the manifest not yet present in ground_truth.json, this
prepares (a) unbiased answer-grid crop strips (faint template-position
circles, no classification color) and (b) the pipeline's own debug overlay —
so ground-truthing is a diff against the pipeline's draft, not blind
reading. The actual read/record step happens in the Claude Code chat session
(Read the generated images, then record_sheet via ground_truth.py's CLI) —
this script only prepares crops and reports what's pending/prepared.

Usage:
    python gt_session.py [--manifest PATH] [--gt PATH] [--split dev] [--limit N]
"""

from __future__ import annotations

import argparse
import json
import os
import sys

_HERE = os.path.dirname(os.path.abspath(__file__))       # .../backend/scripts/omr/dataset_tools
_OMR_SCRIPTS = os.path.dirname(_HERE)                      # .../backend/scripts/omr
_BACKEND = os.path.dirname(os.path.dirname(_OMR_SCRIPTS))  # .../backend
for _p in (_HERE, _BACKEND):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from manifest import load_manifest, sheet_path, sheets_in_split  # noqa: E402
from ground_truth import load_ground_truth, pending_sheets  # noqa: E402
from crop_strips import render_answer_grid_strips, render_full_sheet_overlay  # noqa: E402

DEFAULT_TEMPLATE = os.path.join(_OMR_SCRIPTS, 'omr_template.json')
DEFAULT_MANIFEST = os.path.join(_OMR_SCRIPTS, 'real_samples', 'manifest.json')
DEFAULT_GT = os.path.join(_OMR_SCRIPTS, 'real_samples', 'ground_truth.json')
DEFAULT_STRIP_DIR = os.path.join(_OMR_SCRIPTS, 'real_samples', '_gt_strips')


def main(argv=None):
    parser = argparse.ArgumentParser(description='Prepare the next batch of sheets for visual ground-truthing')
    parser.add_argument('--manifest', default=DEFAULT_MANIFEST)
    parser.add_argument('--template', default=DEFAULT_TEMPLATE)
    parser.add_argument('--gt', default=DEFAULT_GT)
    parser.add_argument('--out-dir', default=DEFAULT_STRIP_DIR)
    parser.add_argument('--split', default=None, help='only prepare sheets in this split (dev/val/test); default: all')
    parser.add_argument('--limit', type=int, default=5, help='max sheets to prepare this run')
    args = parser.parse_args(argv)

    manifest = load_manifest(args.manifest)
    gt = load_ground_truth(args.gt)

    candidate_ids = sheets_in_split(manifest, args.split) if args.split else sorted(manifest['sheets'].keys())
    pending = pending_sheets(gt, candidate_ids)
    batch = pending[: args.limit]

    prepared = []
    for sheet_id in batch:
        image_path = sheet_path(manifest, sheet_id)
        sheet_out_dir = os.path.join(args.out_dir, sheet_id)
        try:
            strips = render_answer_grid_strips(sheet_id, image_path, args.template, sheet_out_dir)
            overlay = render_full_sheet_overlay(sheet_id, image_path, args.template, sheet_out_dir)
            prepared.append({'sheetId': sheet_id, 'image': image_path, 'strips': strips, 'overlay': overlay})
        except Exception as exc:
            prepared.append({'sheetId': sheet_id, 'image': image_path, 'error': str(exc)})

    print(json.dumps({
        'totalCandidates': len(candidate_ids),
        'totalPending': len(pending),
        'preparedThisRun': len(batch),
        'sheets': prepared,
    }, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
