"""
DocumentDetector — finds the largest plausible four-corner document quad in
a frame, ignoring background. Deliberately a single, simple technique
(Canny edges -> contours -> largest sane quad) rather than the previous
engine's multi-fallback approach (SIFT feature registration, ArUco
markers) — see the project plan for why that tradeoff was made.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

from .constants import DOC_MAX_AREA_FRACTION, DOC_MIN_AREA_FRACTION
from .geometry import (
    Quad,
    is_roughly_rectangular,
    order_quad_points,
    quad_area,
    scale_quad,
)

# Downscale targets — detection accuracy barely changes below these widths
# (edges are still crisp) but runtime drops a lot, which matters most for
# the live loop running several times a second.
LIVE_WORK_WIDTH = 640
FULL_WORK_WIDTH = 1400


@dataclass
class Detection:
    quad: Quad | None
    """0..1 heuristic confidence — combines contour area ratio and how
    cleanly it approximated to exactly 4 points."""
    confidence: float
    """0 (nothing found), a partial count when a document-shaped contour
    existed but didn't resolve to exactly 4 corners, or 4 (clean quad)."""
    corners_found: int
    fill_fraction: float
    reason: str | None  # 'no-document' | 'partial-corners' | None (on success)


class DocumentDetector:
    def __init__(
        self,
        *,
        min_area_fraction: float = DOC_MIN_AREA_FRACTION,
        max_area_fraction: float = DOC_MAX_AREA_FRACTION,
    ):
        self.min_area_fraction = min_area_fraction
        self.max_area_fraction = max_area_fraction

    def detect(self, bgr: np.ndarray) -> Detection:
        """Full-resolution pass — used right after a still is captured (or a
        gallery photo is uploaded), before perspective correction."""
        return self._run(bgr, FULL_WORK_WIDTH, allow_edge_touch=False)

    def detect_live(self, bgr: np.ndarray) -> Detection:
        """Cheap pass for the live camera loop, called several times a
        second while the teacher frames the sheet."""
        return self._run(bgr, LIVE_WORK_WIDTH, allow_edge_touch=True)

    # -- internals ---------------------------------------------------

    def _run(self, bgr: np.ndarray, work_width: int, *, allow_edge_touch: bool = False) -> Detection:
        h, w = bgr.shape[:2]
        if w <= 0 or h <= 0:
            return Detection(None, 0.0, 0, 0.0, reason='no-document')

        scale = min(1.0, work_width / float(w))
        work = (
            cv2.resize(bgr, (max(1, int(w * scale)), max(1, int(h * scale))), interpolation=cv2.INTER_AREA)
            if scale < 1.0
            else bgr
        )
        quad, confidence, partial_points = self._find_quad(work, allow_edge_touch=allow_edge_touch)

        if quad is not None:
            if scale < 1.0:
                quad = scale_quad(quad, work.shape[1], work.shape[0], w, h)
            fill = float(quad_area(quad) / float(w * h))
            return Detection(quad, confidence, 4, fill, reason=None)

        if partial_points > 0:
            return Detection(None, 0.0, min(partial_points, 3), 0.0, reason='partial-corners')
        return Detection(None, 0.0, 0, 0.0, reason='no-document')

    def _find_quad(self, bgr: np.ndarray, *, allow_edge_touch: bool = False) -> tuple[Quad | None, float, int]:
        h, w = bgr.shape[:2]
        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        blurred = cv2.GaussianBlur(gray, (5, 5), 0)
        edges = cv2.Canny(blurred, 40, 120)
        edges = cv2.dilate(edges, np.ones((5, 5), np.uint8), iterations=2)
        edges = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))

        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        # Patterned desks can connect to the page through dilated Canny edges.
        # An independent bright-paper contour recovers the outer boundary;
        # it must pass the same geometry, margin and downstream OMR-grid gates.
        _, paper = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        # Opening separates thin bright background patterns from the broad
        # page; closing would instead join those patterns to its perimeter.
        paper = cv2.morphologyEx(paper, cv2.MORPH_OPEN, np.ones((9, 9), np.uint8))
        paper_contours, _ = cv2.findContours(paper, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        contours = list(contours) + list(paper_contours)
        if not contours:
            return None, 0.0, 0

        frame_area = float(w * h)
        best_quad: Quad | None = None
        best_score = 0.0
        edge_quad: Quad | None = None
        edge_score = 0.0
        best_partial_points = 0

        for c in sorted(contours, key=cv2.contourArea, reverse=True)[:8]:
            area = cv2.contourArea(c)
            if area <= 0:
                continue
            area_frac = area / frame_area
            if area_frac < self.min_area_fraction or area_frac > self.max_area_fraction:
                continue

            quad = self._contour_to_quad(c, w, h)
            if quad is None:
                best_partial_points = max(best_partial_points, 3)
                continue
            # A clipped sheet can still form a convincing rectangle. Require
            # visible background around every edge before calling it complete —
            # except live framing, where filling the preview is normal.
            margin = max(3, min(w, h) * 0.015)
            # Two corners along the same frame edge indicate a clipped side.
            # A single near-corner still needs the downstream OMR grid check.
            edge_count = max(np.count_nonzero(edge) for edge in (
                quad[:, 0] <= margin, quad[:, 1] <= margin,
                quad[:, 0] >= w - margin, quad[:, 1] >= h - margin,
            ))
            if edge_count > 1 or (edge_count and not allow_edge_touch):
                best_partial_points = max(best_partial_points, 3)
                continue
            if not is_roughly_rectangular(quad):
                best_partial_points = max(best_partial_points, 3)
                continue
            lengths = [float(np.linalg.norm(quad[(i + 1) % 4] - quad[i])) for i in range(4)]
            # Interior angles alone miss severe foreshortening on a tall
            # trapezoid. Tiny far-edge bubbles cannot be recovered by a warp.
            max_aspect = 1.6
            if any(max(lengths[i], lengths[i + 2]) / max(1.0, min(lengths[i], lengths[i + 2])) > max_aspect
                   for i in (0, 1)):
                best_partial_points = max(best_partial_points, 3)
                continue

            # Prefer bright page-like regions over dark desks / diagonal clutter.
            mask = np.zeros((h, w), dtype=np.uint8)
            cv2.fillConvexPoly(mask, np.round(quad).astype(np.int32), 255)
            mean_bright = float(cv2.mean(gray, mask=mask)[0])
            if mean_bright < 70.0:
                best_partial_points = max(best_partial_points, 3)
                continue
            score = area_frac * (0.35 + 0.65 * (mean_bright / 255.0))
            if edge_count:
                if score > edge_score:
                    edge_score, edge_quad = score, quad
            elif score > best_score:
                best_score = score
                best_quad = quad

        # Prefer the original complete page over a larger desk contour.
        if best_quad is None and edge_quad is not None:
            best_score, best_quad = edge_score, edge_quad
        if best_quad is None:
            return None, 0.0, best_partial_points
        confidence = float(np.clip(best_score / self.max_area_fraction, 0.0, 1.0))
        return best_quad, confidence, 4

    def _contour_to_quad(self, contour, frame_w: int, frame_h: int) -> Quad | None:
        """Resolve a document contour to four corners.

        Phone photos on patterned backgrounds often yield 5–8-point polygons at
        the default epsilon; sweep coarser approximations before giving up.
        """
        peri = cv2.arcLength(contour, True)
        for eps_frac in (0.02, 0.03, 0.04, 0.05, 0.06, 0.08):
            approx = cv2.approxPolyDP(contour, eps_frac * peri, True)
            if len(approx) == 4:
                return order_quad_points(approx.reshape(4, 2))

        hull = cv2.convexHull(contour)
        hull_peri = cv2.arcLength(hull, True)
        for eps_frac in (0.03, 0.05, 0.08):
            approx = cv2.approxPolyDP(hull, eps_frac * hull_peri, True)
            if len(approx) == 4:
                return order_quad_points(approx.reshape(4, 2))

        # Never invent missing corners from a bounding box around a torn,
        # occluded or partial contour.
        return None
