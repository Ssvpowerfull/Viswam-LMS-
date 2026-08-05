"""
Unbiased visual-audit crops for ground-truthing: answer-grid strips with
faint TEMPLATE-position circles only (no classification color, so reading
them isn't biased by the pipeline's own guess), plus a thin wrapper that
renders the pipeline's own debug overlay for the same sheet. Together these
let ground-truthing be done as a diff — read the neutral strip, compare
against what the pipeline already thinks, slow down only where they disagree.
"""

from __future__ import annotations

import os
import sys

import cv2

_HERE = os.path.dirname(os.path.abspath(__file__))
_BACKEND = os.path.dirname(os.path.dirname(os.path.dirname(_HERE)))
if _BACKEND not in sys.path:
    sys.path.insert(0, _BACKEND)

from omr import scan  # noqa: E402
from omr.debug_render import render_debug_sheet  # noqa: E402
from omr.template_loader import bubble_radius_px, load_template, template_size  # noqa: E402

_COLUMN_GAP_NORM = 0.05  # clear x-gap between physical print-columns on this template


def _questions_by_column(template: dict) -> list[list[dict]]:
    """Groups template questions into physical print-columns (by x-gap
    clustering, not a hardcoded column count) each sorted top-to-bottom —
    matches the sheet's actual layout rather than raw question-number order."""
    questions = {q['number']: q for q in template['questions']}
    ref = sorted(
        ((q['number'], q['options'][0]['x']) for q in template['questions']),
        key=lambda t: t[1],
    )
    columns: list[list[int]] = [[ref[0][0]]]
    for (prev_n, prev_x), (cur_n, cur_x) in zip(ref, ref[1:]):
        if cur_x - prev_x > _COLUMN_GAP_NORM:
            columns.append([])
        columns[-1].append(cur_n)
    return [sorted((questions[n] for n in col), key=lambda q: q['number']) for col in columns]


def _run_scan_for_internals(image_path: str, template_path: str) -> tuple[dict, dict]:
    internals: dict = {}
    result = scan(image_path, template_path, debug_hook=internals.update)
    if 'warped' not in internals:
        raise RuntimeError(
            f'could not localize sheet for strip rendering: {image_path} '
            f'(scan ok={result.get("ok")}, error={result.get("error")})'
        )
    return internals, result


def render_answer_grid_strips(
    sheet_id: str,
    image_path: str,
    template_path: str,
    out_dir: str,
    rows_per_strip: int = 9,
    upscale: float = 2.5,
) -> list[str]:
    template = load_template(template_path)
    W, H = template_size(template)
    radius_px = bubble_radius_px(template)

    internals, _result = _run_scan_for_internals(image_path, template_path)
    warped = internals['warped']

    columns = _questions_by_column(template)
    os.makedirs(out_dir, exist_ok=True)
    out_paths = []

    for col_idx, col_questions in enumerate(columns):
        for start in range(0, len(col_questions), rows_per_strip):
            chunk = col_questions[start:start + rows_per_strip]
            if not chunk:
                continue

            xs = [int(round(opt['x'] * W)) for q in chunk for opt in q['options']]
            ys = [int(round(opt['y'] * H)) for q in chunk for opt in q['options']]
            pad_x = int(round(radius_px * 3))
            pad_y = int(round(radius_px * 4))
            x0, x1 = max(0, min(xs) - pad_x), min(W, max(xs) + pad_x)
            y0, y1 = max(0, min(ys) - pad_y), min(H, max(ys) + pad_y)
            crop = warped[y0:y1, x0:x1].copy()

            for q in chunk:
                q_left_x = min(int(round(opt['x'] * W)) for opt in q['options'])
                q_y = int(round(q['options'][0]['y'] * H))
                cv2.putText(
                    crop, f"Q{q['number']}",
                    (max(0, q_left_x - x0 - int(round(radius_px * 2.8))), max(12, q_y - y0 + 5)),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.55, (0, 0, 0), 1, cv2.LINE_AA,
                )
                for opt in q['options']:
                    cx = int(round(opt['x'] * W)) - x0
                    cy = int(round(opt['y'] * H)) - y0
                    cv2.circle(crop, (cx, cy), int(round(radius_px)), (160, 160, 160), 1, cv2.LINE_AA)

            upscaled = cv2.resize(crop, None, fx=upscale, fy=upscale, interpolation=cv2.INTER_CUBIC)
            first_q, last_q = chunk[0]['number'], chunk[-1]['number']
            out_path = os.path.join(out_dir, f'{sheet_id}_col{col_idx + 1}_Q{first_q}-{last_q}.png')
            cv2.imwrite(out_path, upscaled)
            out_paths.append(out_path)

    return out_paths


def render_full_sheet_overlay(
    sheet_id: str,
    image_path: str,
    template_path: str,
    out_dir: str,
    distinguish_invalid: bool = False,
) -> str:
    internals, _result = _run_scan_for_internals(image_path, template_path)
    os.makedirs(out_dir, exist_ok=True)
    out_path = os.path.join(out_dir, f'{sheet_id}_overlay.png')
    return render_debug_sheet(
        internals['warped'],
        internals['question_centers'],
        internals['question_metrics'],
        internals['decisions'],
        internals['radius_px'],
        out_path,
        distinguish_invalid=distinguish_invalid,
    )
