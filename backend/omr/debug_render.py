"""
Debug-image rendering for the answer-bubble grid.

Draws only what's already computed by omr.scanner.scan() (via its
debug_hook) — no image processing of its own. Deliberately takes only
question-scoped data (never roll/program/testName), so it structurally
cannot couple to the header path.

Color spec (per product requirement):
  green  = filled
  red    = empty / erased
  yellow = uncertain (and invalid, unless distinguish_invalid=True -> orange)
  blue outline = detected ink contour (when shape validation found one)
"""

from __future__ import annotations

import logging
import os

import cv2
import numpy as np

logger = logging.getLogger(__name__)

COLOR_FILLED = (0, 200, 0)      # green (BGR)
COLOR_EMPTY = (0, 0, 220)       # red
COLOR_UNCERTAIN = (0, 215, 255)  # yellow
COLOR_INVALID_DISTINCT = (0, 140, 255)  # orange, opt-in only
COLOR_CONTOUR = (255, 120, 0)   # blue

_STATE_COLOR = {
    'filled': COLOR_FILLED,
    'empty': COLOR_EMPTY,
    'erased': COLOR_EMPTY,
    'uncertain': COLOR_UNCERTAIN,
    'invalid': COLOR_UNCERTAIN,  # overridden to orange when distinguish_invalid=True
    'partial': COLOR_UNCERTAIN,
    'blank': COLOR_EMPTY,
}


def _bubble_color(final_state: str, distinguish_invalid: bool) -> tuple:
    if distinguish_invalid and final_state == 'invalid':
        return COLOR_INVALID_DISTINCT
    return _STATE_COLOR.get(final_state, COLOR_UNCERTAIN)


def render_debug_sheet(
    warped_bgr: np.ndarray,
    question_centers: dict,
    question_metrics: dict,
    decisions: dict,
    radius_px: float,
    out_path: str,
    distinguish_invalid: bool = False,
) -> str:
    """
    question_centers: {qnum: [(label, cx, cy), ...]} — exactly scanner.py's dict.
    question_metrics: {qnum: [(label, fill_ratio, darkness, local_contrast), ...]}
    decisions: {qnum: decision_dict_from_pick_winner} — decision['bubbles'][label]
        holds 'state', 'confidence', 'fillRatio', and (if annotate_answer_shapes
        already ran) 'finalState' / 'shape' / 'shapeReasons'.

    Returns out_path. Writes a lossless PNG (JPEG ringing would corrupt the
    thin contour/text annotations). Never mutates warped_bgr.
    """
    canvas = warped_bgr.copy()
    if canvas.ndim == 2:
        canvas = cv2.cvtColor(canvas, cv2.COLOR_GRAY2BGR)

    r = max(1, int(round(radius_px)))
    font = cv2.FONT_HERSHEY_SIMPLEX
    font_scale = max(0.24, min(0.36, radius_px / 36.0))
    text_offset = int(round(radius_px * 1.3))

    metrics_by_q = {}
    for qnum, opts in (question_metrics or {}).items():
        metrics_by_q[qnum] = {o[0]: o for o in opts}

    for qnum, centers in (question_centers or {}).items():
        decision = decisions.get(qnum, {}) if decisions else {}
        bubbles = decision.get('bubbles', {}) or {}

        leftmost = min(centers, key=lambda t: t[1]) if centers else None
        if leftmost is not None:
            qx, qy = leftmost[1], leftmost[2]
            cv2.putText(
                canvas, f'Q{qnum}', (max(0, qx - text_offset - 14), max(12, qy - text_offset)),
                font, font_scale + 0.05, (40, 40, 40), 1, cv2.LINE_AA,
            )

        for label, cx, cy in centers:
            info = bubbles.get(label, {})
            final_state = info.get('finalState') or info.get('state') or 'uncertain'
            color = _bubble_color(final_state, distinguish_invalid)

            cv2.circle(canvas, (cx, cy), r, color, 2, cv2.LINE_AA)

            shape = info.get('shape') or {}
            contour_global = shape.get('contourGlobal')
            if contour_global:
                try:
                    contour = np.array(contour_global, dtype=np.int32).reshape(-1, 1, 2)
                    cv2.drawContours(canvas, [contour], -1, COLOR_CONTOUR, 1, cv2.LINE_AA)
                except Exception:
                    logger.debug('failed to draw contour for Q%s option %s', qnum, label, exc_info=True)

            conf_pct = round(float(info.get('confidence', 0.0)) * 100)
            fill_ratio = info.get('fillRatio', 0.0)
            shape_score = shape.get('shapeScore', 0.0)
            label_text = f'{label}:{conf_pct:.0f}% f={fill_ratio:.2f} s={shape_score:.2f}'
            cv2.putText(
                canvas, label_text, (cx - r, cy + r + 10),
                font, font_scale, color, 1, cv2.LINE_AA,
            )

    os.makedirs(os.path.dirname(out_path) or '.', exist_ok=True)
    ok = cv2.imwrite(out_path, canvas)
    if not ok:
        raise IOError(f'Failed to write debug image to {out_path}')
    return out_path
