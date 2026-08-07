"""
PerspectiveCorrection — warps a detected (or manually placed) document quad
into a perfectly rectangular canonical-size image. Never runs OMR on the
raw camera image; this is always the step between detection and enhancement.
"""

from __future__ import annotations

import cv2
import numpy as np

from .geometry import Quad, perspective_matrix


def warp_to_document(bgr: np.ndarray, quad: Quad, canonical_w: int, canonical_h: int) -> np.ndarray:
    """Perspective-warps `quad` (tl,tr,br,bl, in `bgr`'s pixel space) onto a
    canonical_w x canonical_h rectangle."""
    matrix = perspective_matrix(quad, canonical_w, canonical_h)
    return cv2.warpPerspective(
        bgr,
        matrix,
        (canonical_w, canonical_h),
        flags=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_REPLICATE,
    )


def add_minimal_margin(bgr: np.ndarray, *, margin_frac: float = 0.02) -> np.ndarray:
    """Pads the tightly-rectified page with a small near-white margin so
    edge content (corner markers, the outermost bubble column) isn't cropped
    flush against the frame — 'crop exactly to the document edges with
    minimal padding', not zero padding, since zero padding clips ink sitting
    right on the detected boundary."""
    if bgr is None or margin_frac <= 0:
        return bgr
    h, w = bgr.shape[:2]
    pad_x = max(1, int(round(w * margin_frac)))
    pad_y = max(1, int(round(h * margin_frac)))
    return cv2.copyMakeBorder(
        bgr, pad_y, pad_y, pad_x, pad_x, cv2.BORDER_CONSTANT, value=(250, 250, 250),
    )
