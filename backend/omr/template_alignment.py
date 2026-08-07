"""
TemplateAlignment — verifies the perspective-warped page against the four
printed corner-marker squares and applies a small residual-correction warp
when they're found slightly off from where the initial perspective
transform put them. Runs after PerspectiveCorrection and before
ImageEnhancer, on the plain warped color image, so the refined geometry is
what gets enhanced (not a second independently-warped plane).
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from .constants import CORNER_MIN_CONFIDENCE, CORNER_SEARCH_FACTOR
from .template_io import corner_marker_size_px, template_size

CORNER_ORDER = ('tl', 'tr', 'br', 'bl')


@dataclass
class AlignmentResult:
    bgr: np.ndarray
    found_corners: dict[str, tuple[float, float]]
    confidence: float  # mean per-corner confidence, 0..1
    all_corners_found: bool


def _find_marker_near(
    gray: np.ndarray, expected_xy: tuple[float, float], search_radius: int, marker_size: float,
) -> tuple[tuple[float, float] | None, float]:
    """Corner markers are printed solid black squares — the darkest local
    patch (box-filtered at marker scale) within `search_radius` of the
    expected position is almost always the real marker, absorbing whatever
    small warp/perspective residual the initial transform left behind."""
    ex, ey = expected_xy
    h, w = gray.shape[:2]
    half = max(4, int(marker_size * 0.5))
    x0, x1 = max(0, int(ex - search_radius)), min(w, int(ex + search_radius))
    y0, y1 = max(0, int(ey - search_radius)), min(h, int(ey + search_radius))
    if x1 - x0 < half * 2 or y1 - y0 < half * 2:
        return None, 0.0

    window = gray[y0:y1, x0:x1].astype(np.float32)
    k = max(3, half | 1)
    darkness_map = cv2.boxFilter(255.0 - window, ddepth=-1, ksize=(k, k))
    iy, ix = np.unravel_index(int(np.argmax(darkness_map)), darkness_map.shape)
    darkness = float(darkness_map[iy, ix]) / 255.0  # 1.0 = solid black patch
    return (float(x0 + ix), float(y0 + iy)), float(np.clip(darkness, 0.0, 1.0))


class TemplateAlignment:
    def align(self, bgr: np.ndarray, template: dict) -> AlignmentResult:
        markers = (template.get('cornerMarkers') or {}).get('points') or {}
        w, h = template_size(template)
        marker_size = corner_marker_size_px(template)
        search_radius = int(marker_size * CORNER_SEARCH_FACTOR)
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY) if bgr.ndim == 3 else bgr

        found: dict[str, tuple[float, float]] = {}
        confidences: list[float] = []
        for name in CORNER_ORDER:
            point = markers.get(name)
            if not point:
                continue
            expected = (point['x'] * w, point['y'] * h)
            result, confidence = _find_marker_near(gray, expected, search_radius, marker_size)
            if result is None or confidence < CORNER_MIN_CONFIDENCE:
                continue
            found[name] = result
            confidences.append(confidence)

        mean_confidence = float(np.mean(confidences)) if confidences else 0.0
        all_found = len(found) == 4

        refined_bgr = bgr
        if all_found:
            refined_bgr = self._refine_warp(bgr, found, markers, w, h)

        return AlignmentResult(
            bgr=refined_bgr,
            found_corners=found,
            confidence=mean_confidence,
            all_corners_found=all_found,
        )

    def _refine_warp(
        self, bgr: np.ndarray, found: dict[str, tuple[float, float]], markers: dict, w: int, h: int,
    ) -> np.ndarray:
        src = np.array([found[name] for name in CORNER_ORDER], dtype=np.float32)
        dst = np.array(
            [[markers[name]['x'] * w, markers[name]['y'] * h] for name in CORNER_ORDER], dtype=np.float32,
        )
        # Guard against a degenerate/near-collapsed refinement quad.
        if cv2.contourArea(src) < (w * h) * 0.05:
            return bgr
        matrix = cv2.getPerspectiveTransform(src, dst)
        return cv2.warpPerspective(
            bgr, matrix, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE,
        )
