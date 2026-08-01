"""Estimate (dx, dy) offsets after warp using strong pen marks."""

from __future__ import annotations

import numpy as np

from .bubble_detector import _metrics_at, px_from_norm
from .template_loader import bubble_radius_px, template_size


def _best_offset_at(
    gray: np.ndarray,
    cx: int,
    cy: int,
    rad: float,
    search: int,
    step: int,
) -> tuple[float, int, int, float, float]:
    best = None
    for dy in range(-search, search + 1, step):
        for dx in range(-search, search + 1, step):
            fr, d, lc = _metrics_at(gray, cx + dx, cy + dy, rad)
            score = d * (0.4 + 0.6 * lc) + fr * 40.0
            if best is None or score > best[0]:
                best = (score, dx, dy, lc, d)
    return best  # type: ignore[return-value]


def estimate_grid_offset(
    gray: np.ndarray, template: dict, search: int = 12, step: int = 3
) -> tuple[int, int, int]:
    """
    Find median (dx, dy) where filled *answer* bubbles are strongest.

    Returns (dx, dy, n_strong). (0,0,0) if not enough evidence.
    """
    W, H = template_size(template)
    rad = bubble_radius_px(template)
    offsets: list[tuple[int, int]] = []

    for q in template.get("questions") or []:
        for opt in q.get("options") or []:
            cx, cy = px_from_norm(opt["x"], opt["y"], W, H)
            best = _best_offset_at(gray, cx, cy, rad, search, step)
            if best and best[3] >= 0.42 and best[4] >= 160:
                offsets.append((best[1], best[2]))

    if len(offsets) < 8:
        return 0, 0, len(offsets)

    dx = int(round(float(np.median([o[0] for o in offsets]))))
    dy = int(round(float(np.median([o[1] for o in offsets]))))
    return dx, dy, len(offsets)


def estimate_header_offset(
    gray: np.ndarray, template: dict, search: int = 15, step: int = 3
) -> tuple[int, int, int]:
    """
    Offset for roll / program / test-name band only.

    Answer-grid drift often differs from the header band after a soft warp,
    so this must stay independent of estimate_grid_offset.
    """
    W, H = template_size(template)
    rad = bubble_radius_px(template)
    offsets: list[tuple[int, int]] = []

    for pos in template.get("rollNumber") or []:
        for opt in pos.get("options") or []:
            cx, cy = px_from_norm(opt["x"], opt["y"], W, H)
            best = _best_offset_at(gray, cx, cy, rad, search, step)
            # Digits are dense; require strong pen-like peaks only
            if best and best[3] >= 0.50 and best[4] >= 170:
                offsets.append((best[1], best[2]))

    for section in ("program", "testName"):
        for p in template.get(section) or []:
            cx, cy = px_from_norm(p["x"], p["y"], W, H)
            best = _best_offset_at(gray, cx, cy, rad, search, step)
            if best and best[3] >= 0.50 and best[4] >= 170:
                offsets.append((best[1], best[2]))

    if len(offsets) < 4:
        return 0, 0, len(offsets)

    dx = int(round(float(np.median([o[0] for o in offsets]))))
    dy = int(round(float(np.median([o[1] for o in offsets]))))
    return dx, dy, len(offsets)
