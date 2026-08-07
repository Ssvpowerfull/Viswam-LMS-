"""
Camera-only hierarchical document localization.

Used EXCLUSIVELY by the live camera capture workflow (quick_check /
camera-prep). The gallery/upload OMR path never imports this module and
detector.py / scanner.py's shared localize_sheet() / _localize_best_orientation()
are called here read-only (as one candidate SOURCE among several) — never
modified. That's the boundary this whole module exists to respect: gallery
recognition must not change by one pixel because of anything in this file.

Replaces "trust the single best guess from one contour search" with:

  Stage 1  Generate candidate page quadrilaterals from multiple independent
           methods (adaptive threshold, Canny, morphology, Hough lines,
           edge-density map, paper-color segmentation, the existing
           document-contour detector, and the existing SIFT/ArUco cascade).
  Stage 2  Score every candidate on geometry/photometry alone (no template
           knowledge yet): convexity, rectangularity, edge strength/
           continuity, corner sharpness, perspective consistency, white-page
           probability, internal texture, border contrast, contour
           confidence (cross-method agreement).
  Stage 3  Register the top-K candidates against the template independently
           (registration confidence, registration error, fiducial
           visibility, aspect-ratio match, bubble-grid alignment).
  Stage 4  Rank by a weighted combination of Stage 2 + Stage 3 — never a
           single metric.
  Stage 5  Reject everything (ask for another capture) if the best
           candidate's combined confidence is still low. Never fall back to
           "use the largest contour" or "use the image bounds" as the page.
  Stage 6  Save a debug overlay per candidate (contour, score, registration
           confidence, accept/reject reason) for every call.

NOTE on Stage 5's threshold: this module ships with a reasoned, DOCUMENTED
starting threshold, not a two-example guess (see the mistake logged in
_engine.py's history). It MUST be recalibrated against
scratchpad/omr_validation's 150-image labeled set (or a successor) before
being trusted as final — see VALIDATION_REPORT.md's methodology. Treat
CANDIDATE_ACCEPT_THRESHOLD below as provisional until that's done.
"""

from __future__ import annotations

import os
import sys
import time
from typing import Any, Optional

import cv2
import numpy as np

from .constants import CORNER_ORDER
from .detector import (
    find_document_quad,
    find_paper_quad,
    order_quad_points,
    verify_and_refine_corners,
    warp_lock_score,
)
from .preprocess import to_gray

# Provisional — see module docstring. Chosen as a conservative middle value
# pending empirical recalibration on the labeled validation set (the
# combinedScore formula validated last round scored AUC=0.62 on ad-hoc
# weights; this module's weights are different and untested at scale).
CANDIDATE_ACCEPT_THRESHOLD = 55.0
TOP_K_FOR_REGISTRATION = 6
MAX_CANDIDATES_PER_METHOD = 3
DEDUPE_IOU_THRESHOLD = 0.75


# =============================================================================
# Small geometry helpers
# =============================================================================


def _quad_area(quad: np.ndarray) -> float:
    return float(abs(cv2.contourArea(quad.astype(np.float32))))


def _quad_iou(a: np.ndarray, b: np.ndarray, canvas_shape: tuple[int, int]) -> float:
    h, w = canvas_shape
    ma = np.zeros((h, w), dtype=np.uint8)
    mb = np.zeros((h, w), dtype=np.uint8)
    cv2.fillConvexPoly(ma, a.astype(np.int32), 255)
    cv2.fillConvexPoly(mb, b.astype(np.int32), 255)
    inter = float(np.count_nonzero(cv2.bitwise_and(ma, mb)))
    union = float(np.count_nonzero(cv2.bitwise_or(ma, mb)))
    return inter / union if union > 0 else 0.0


def _four_point_from_contour(contour, eps_fracs=(0.02, 0.035, 0.05, 0.08)) -> Optional[np.ndarray]:
    peri = cv2.arcLength(contour, True)
    if peri <= 0:
        return None
    for eps in eps_fracs:
        approx = cv2.approxPolyDP(contour, eps * peri, True)
        if len(approx) == 4:
            return approx.reshape(4, 2).astype(np.float32)
    rect = cv2.minAreaRect(contour)
    return cv2.boxPoints(rect).astype(np.float32)


def _is_degenerate_full_frame(quad: np.ndarray, img_w: int, img_h: int, tol_frac: float = 0.008) -> bool:
    """True when a candidate is (near enough to) the image's own four
    corners — a method giving up and returning "the whole photo is the
    document" rather than a real boundary. This is NOT the same question as
    "did the sheet genuinely fill ~100% of frame" (a real, good capture can
    do that too, with corners a few px inset) — it only fires on an exact,
    to-the-pixel match, which a real detected boundary essentially never
    produces (compare against a same-shaped good capture where the closest
    corner still sits >20px in). Scoped to filtering individual candidates
    OUT of the ensemble (see generate_candidates) — never used to reject a
    whole capture on its own, which is what made this check overreach when
    it was tried as a blanket accept/reject two iterations ago.
    """
    tol = max(2.0, tol_frac * min(img_w, img_h))
    frame_corners = np.array(
        [[0, 0], [img_w - 1, 0], [img_w - 1, img_h - 1], [0, img_h - 1]], dtype=np.float64,
    )
    ordered = order_quad_points(quad)
    dists = [float(np.linalg.norm(ordered[i] - frame_corners[i])) for i in range(4)]
    return max(dists) <= tol


def _plausible_quad(quad: np.ndarray, img_w: int, img_h: int, target_aspect: float) -> bool:
    """Cheap sanity filter before a candidate is even scored — not the real
    accept/reject decision (Stage 2/3/4/5 do that), just keeps degenerate
    slivers, full-frame-fallback candidates, and off-aspect blobs out of the
    candidate pool so they can't dilute a consensus average with the real
    (non-degenerate) candidates other methods found."""
    if quad is None or len(quad) != 4:
        return False
    if _is_degenerate_full_frame(quad, img_w, img_h):
        return False
    area = _quad_area(quad)
    frame_area = float(img_w * img_h)
    if frame_area <= 0 or area / frame_area < 0.03:
        return False
    ordered = order_quad_points(quad)
    side = lambda i, j: float(np.linalg.norm(ordered[i] - ordered[j]))
    w_top, w_bot = side(0, 1), side(3, 2)
    h_left, h_right = side(0, 3), side(1, 2)
    avg_w = (w_top + w_bot) / 2.0
    avg_h = (h_left + h_right) / 2.0
    if avg_w < 1 or avg_h < 1:
        return False
    aspect = min(avg_w, avg_h) / max(avg_w, avg_h)
    target = min(target_aspect, 1 / target_aspect) if target_aspect > 0 else aspect
    # generous tolerance — this is only a sanity filter, real scoring follows
    return 0.35 <= aspect / max(target, 1e-3) <= 2.8 if target > 0 else True


# =============================================================================
# Stage 1 — candidate generation (multiple independent methods)
# =============================================================================


def _contours_to_quads(mask_or_edges: np.ndarray, img_w: int, img_h: int, target_aspect: float, limit: int) -> list[np.ndarray]:
    contours, _ = cv2.findContours(mask_or_edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    contours = sorted(contours, key=cv2.contourArea, reverse=True)[: limit * 3]
    out = []
    for c in contours:
        hull = cv2.convexHull(c)
        quad = _four_point_from_contour(hull)
        if quad is not None and _plausible_quad(quad, img_w, img_h, target_aspect):
            out.append(quad)
        if len(out) >= limit:
            break
    return out


def _candidates_adaptive_threshold(gray, img_w, img_h, target_aspect, limit) -> list[np.ndarray]:
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    thresh = cv2.adaptiveThreshold(
        blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 35, 10,
    )
    thresh = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, np.ones((15, 15), np.uint8))
    return _contours_to_quads(thresh, img_w, img_h, target_aspect, limit)


def _candidates_canny(gray, img_w, img_h, target_aspect, limit) -> list[np.ndarray]:
    blurred = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(blurred, 30, 100)
    edges = cv2.dilate(edges, np.ones((5, 5), np.uint8), iterations=2)
    edges = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    return _contours_to_quads(edges, img_w, img_h, target_aspect, limit)


def _candidates_morphology(gray, img_w, img_h, target_aspect, limit) -> list[np.ndarray]:
    grad = cv2.morphologyEx(gray, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    _, mask = cv2.threshold(grad, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((21, 21), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((7, 7), np.uint8))
    return _contours_to_quads(mask, img_w, img_h, target_aspect, limit)


def _candidates_edge_density(gray, img_w, img_h, target_aspect, limit) -> list[np.ndarray]:
    edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 25, 90)
    density = cv2.boxFilter(edges.astype(np.float32), -1, (31, 31))
    density_u8 = np.clip(density, 0, 255).astype(np.uint8)
    _, mask = cv2.threshold(density_u8, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((25, 25), np.uint8))
    return _contours_to_quads(mask, img_w, img_h, target_aspect, limit)


def _candidates_hough_lines(gray, img_w, img_h, target_aspect, limit) -> list[np.ndarray]:
    edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 40, 120)
    lines = cv2.HoughLinesP(
        edges, 1, np.pi / 180, threshold=80,
        minLineLength=min(img_w, img_h) * 0.25, maxLineGap=20,
    )
    if lines is None or len(lines) < 4:
        return []
    lines = np.asarray(lines).reshape(-1, 4)
    horiz, vert = [], []
    for line in lines:
        x1, y1, x2, y2 = line
        angle = abs(np.degrees(np.arctan2(y2 - y1, x2 - x1)))
        if angle < 20 or angle > 160:
            horiz.append((x1, y1, x2, y2))
        elif 70 < angle < 110:
            vert.append((x1, y1, x2, y2))
    if len(horiz) < 2 or len(vert) < 2:
        return []

    def _line_extent_y(l):
        return (l[1] + l[3]) / 2.0

    def _line_extent_x(l):
        return (l[0] + l[2]) / 2.0

    horiz.sort(key=_line_extent_y)
    vert.sort(key=_line_extent_x)
    top, bottom = horiz[0], horiz[-1]
    left, right = vert[0], vert[-1]

    def _intersect(l1, l2):
        x1, y1, x2, y2 = l1
        x3, y3, x4, y4 = l2
        denom = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4)
        if abs(denom) < 1e-6:
            return None
        px = ((x1 * y2 - y1 * x2) * (x3 - x4) - (x1 - x2) * (x3 * y4 - y3 * x4)) / denom
        py = ((x1 * y2 - y1 * x2) * (y3 - y4) - (y1 - y2) * (x3 * y4 - y3 * x4)) / denom
        return (px, py)

    corners = []
    for h_line in (top, bottom):
        for v_line in (left, right):
            pt = _intersect(h_line, v_line)
            if pt is not None:
                corners.append(pt)
    if len(corners) != 4:
        return []
    quad = np.array(corners, dtype=np.float32)
    quad = np.clip(quad, [0, 0], [img_w - 1, img_h - 1])
    if _plausible_quad(quad, img_w, img_h, target_aspect):
        return [quad]
    return []


def _candidates_paper_segmentation(img, img_w, img_h) -> list[np.ndarray]:
    quad = find_paper_quad(img)
    return [np.asarray(quad, dtype=np.float32)] if quad is not None else []


def _candidates_document_contour(img, img_w, img_h, target_aspect) -> list[np.ndarray]:
    quad, _ = find_document_quad(img, target_aspect=target_aspect)
    return [np.asarray(quad, dtype=np.float32)] if quad is not None else []


def generate_candidates(img: np.ndarray, template: dict, *, fast_mode: bool = False) -> list[dict]:
    """Stage 1. Returns a deduplicated list of
    {'quad', 'methods': [names], 'agreement': int}."""
    ih, iw = img.shape[:2]
    W, H = template["canonicalWidth"], template["canonicalHeight"]
    target_aspect = W / float(H)
    gray = to_gray(img)

    if fast_mode:
        method_results: dict[str, list[np.ndarray]] = {
            "paper-segmentation": _candidates_paper_segmentation(img, iw, ih),
            "document-contour": _candidates_document_contour(img, iw, ih, target_aspect),
        }
    else:
        method_results = {
            "adaptive-threshold": _candidates_adaptive_threshold(gray, iw, ih, target_aspect, MAX_CANDIDATES_PER_METHOD),
            "canny": _candidates_canny(gray, iw, ih, target_aspect, MAX_CANDIDATES_PER_METHOD),
            "morphology": _candidates_morphology(gray, iw, ih, target_aspect, MAX_CANDIDATES_PER_METHOD),
            "edge-density": _candidates_edge_density(gray, iw, ih, target_aspect, MAX_CANDIDATES_PER_METHOD),
            "hough-lines": _candidates_hough_lines(gray, iw, ih, target_aspect, MAX_CANDIDATES_PER_METHOD),
            "paper-segmentation": _candidates_paper_segmentation(img, iw, ih),
            "document-contour": _candidates_document_contour(img, iw, ih, target_aspect),
        }

    flat: list[tuple[str, np.ndarray]] = []
    for method, quads in method_results.items():
        for q in quads:
            # paper-segmentation / document-contour build their own quads
            # directly (detector.py helpers) rather than through
            # _contours_to_quads, so they never passed _plausible_quad —
            # apply it uniformly here so a give-up-and-return-the-frame
            # result from EITHER path can't enter the candidate pool.
            if not _plausible_quad(q, iw, ih, target_aspect):
                continue
            flat.append((method, order_quad_points(q)))

    # Dedupe by IoU, merging agreeing methods into one candidate. Averaging
    # (not "keep whichever method happened to run first") matters: each
    # method's raw quad has its own independent pixel-level noise, and a
    # plain first-wins keep let one method's few-tens-of-pixels imprecision
    # silently win even when 5 other methods agreed on a tighter quad —
    # which is exactly what registration needs corner-square search
    # (a ~55px radius) to succeed. Consensus mean is the whole point of
    # having multiple independent methods agree in the first place.
    merged: list[dict] = []
    canvas_shape = (ih, iw)
    for method, quad in flat:
        placed = False
        for entry in merged:
            if _quad_iou(entry["quad"], quad, canvas_shape) >= DEDUPE_IOU_THRESHOLD:
                entry["_quad_sum"] += quad
                entry["_quad_count"] += 1
                entry["quad"] = entry["_quad_sum"] / entry["_quad_count"]
                entry["methods"].append(method)
                placed = True
                break
        if not placed:
            merged.append({"quad": quad, "methods": [method], "_quad_sum": quad.copy(), "_quad_count": 1})
    for entry in merged:
        entry["agreement"] = len(set(entry["methods"]))
        del entry["_quad_sum"], entry["_quad_count"]
    return merged


# =============================================================================
# Stage 2 — per-candidate geometric / photometric scoring (no template yet)
# =============================================================================


def _edge_strength_and_continuity(gray: np.ndarray, quad: np.ndarray) -> tuple[float, float]:
    """Sample gradient magnitude along the quad boundary."""
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    mag = cv2.magnitude(gx, gy)
    h, w = gray.shape[:2]
    samples = []
    n_per_edge = 30
    for i in range(4):
        p0, p1 = quad[i], quad[(i + 1) % 4]
        for t in np.linspace(0.05, 0.95, n_per_edge):
            x, y = p0 + (p1 - p0) * t
            xi, yi = int(round(x)), int(round(y))
            if 0 <= xi < w and 0 <= yi < h:
                samples.append(float(mag[yi, xi]))
    if not samples:
        return 0.0, 0.0
    arr = np.asarray(samples)
    strength = float(np.clip(np.mean(arr) / 60.0 * 100.0, 0, 100))
    continuity = float(np.clip(np.mean(arr > 25.0) * 100.0, 0, 100))
    return strength, continuity


def _corner_sharpness(gray: np.ndarray, quad: np.ndarray) -> float:
    h, w = gray.shape[:2]
    harris = cv2.cornerHarris(gray.astype(np.float32), blockSize=5, ksize=3, k=0.04)
    harris = cv2.dilate(harris, None)
    thresh = 0.01 * harris.max() if harris.max() > 0 else 0
    scores = []
    win = max(6, int(min(w, h) * 0.02))
    for (x, y) in quad:
        xi, yi = int(round(x)), int(round(y))
        x0, x1 = max(0, xi - win), min(w, xi + win)
        y0, y1 = max(0, yi - win), min(h, yi + win)
        if x1 <= x0 or y1 <= y0:
            scores.append(0.0)
            continue
        patch = harris[y0:y1, x0:x1]
        scores.append(float(np.count_nonzero(patch > thresh)) / max(1, patch.size))
    return float(np.clip(np.mean(scores) * 400.0, 0, 100)) if scores else 0.0


def _white_page_probability(img: np.ndarray, quad: np.ndarray) -> tuple[float, float]:
    """Returns (whitePageProbability, borderContrast) — brightness/saturation
    inside the quad vs. just outside its boundary."""
    h, w = img.shape[:2]
    mask_in = np.zeros((h, w), dtype=np.uint8)
    cv2.fillConvexPoly(mask_in, quad.astype(np.int32), 255)
    eroded = cv2.erode(mask_in, np.ones((15, 15), np.uint8))
    dilated = cv2.dilate(mask_in, np.ones((25, 25), np.uint8))
    ring_out = cv2.subtract(dilated, mask_in)

    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    val, sat = hsv[..., 2], hsv[..., 1]
    inside_px = eroded > 0
    outside_px = ring_out > 0
    if not np.any(inside_px):
        return 0.0, 0.0
    mean_v_in = float(np.mean(val[inside_px]))
    mean_s_in = float(np.mean(sat[inside_px]))
    white_prob = float(np.clip((mean_v_in - 90) / 130.0 * 100 - mean_s_in * 0.3, 0, 100))
    if np.any(outside_px):
        mean_v_out = float(np.mean(val[outside_px]))
        border_contrast = float(np.clip(abs(mean_v_in - mean_v_out) / 80.0 * 100, 0, 100))
    else:
        border_contrast = 50.0
    return white_prob, border_contrast


def _internal_texture_score(gray: np.ndarray, quad: np.ndarray) -> float:
    """Printed bubbles/text produce moderate internal edge density — near-zero
    for a blank/plain surface, very high for random clutter (fabric, gravel)."""
    h, w = gray.shape[:2]
    mask = np.zeros((h, w), dtype=np.uint8)
    cv2.fillConvexPoly(mask, quad.astype(np.int32), 255)
    mask = cv2.erode(mask, np.ones((9, 9), np.uint8))
    edges = cv2.Canny(gray, 40, 120)
    inside = edges[mask > 0]
    if inside.size == 0:
        return 0.0
    density = float(np.mean(inside > 0))
    # Ideal bubble-sheet interior density ~0.02-0.12; score peaks there and
    # falls off both toward "blank" and toward "textured clutter".
    ideal = 0.06
    dist = abs(density - ideal) / ideal
    return float(np.clip(100.0 - dist * 60.0, 0, 100))


def score_candidate_geometry(img: np.ndarray, gray: np.ndarray, quad: np.ndarray, agreement: int) -> dict:
    ih, iw = img.shape[:2]
    convex_ok = bool(cv2.isContourConvex(quad.astype(np.int32)))
    hull = cv2.convexHull(quad.astype(np.float32))
    hull_area = float(cv2.contourArea(hull))
    area = _quad_area(quad)
    convexity = 100.0 if convex_ok else float(np.clip((area / hull_area) * 100, 0, 100)) if hull_area > 1e-3 else 0.0

    rect = cv2.minAreaRect(quad.astype(np.float32))
    rect_area = float(rect[1][0]) * float(rect[1][1])
    rectangularity = float(np.clip((area / rect_area) * 100, 0, 100)) if rect_area > 1e-3 else 0.0

    edge_strength, edge_continuity = _edge_strength_and_continuity(gray, quad)
    corner_sharpness = _corner_sharpness(gray, quad)
    white_prob, border_contrast = _white_page_probability(img, quad)
    texture = _internal_texture_score(gray, quad)

    def _angle(a, b, c):
        v1, v2 = a - b, c - b
        n1, n2 = np.linalg.norm(v1), np.linalg.norm(v2)
        if n1 < 1e-6 or n2 < 1e-6:
            return 90.0
        cosang = float(np.dot(v1, v2) / (n1 * n2))
        return float(np.degrees(np.arccos(np.clip(cosang, -1, 1))))

    angles = [_angle(quad[3], quad[0], quad[1]), _angle(quad[0], quad[1], quad[2]),
              _angle(quad[1], quad[2], quad[3]), _angle(quad[2], quad[3], quad[0])]
    max_dev = max(abs(a - 90.0) for a in angles)
    perspective_consistency = float(np.clip(100.0 - max_dev * 2.5, 0, 100))

    contour_confidence = float(np.clip(30.0 + (agreement - 1) * 25.0, 0, 100))

    weights = {
        "convexity": 0.10, "rectangularity": 0.14, "edgeStrength": 0.10,
        "edgeContinuity": 0.10, "cornerSharpness": 0.10, "perspectiveConsistency": 0.12,
        "whitePageProbability": 0.12, "textureScore": 0.08, "borderContrast": 0.08,
        "contourConfidence": 0.06,
    }
    parts = {
        "convexity": convexity, "rectangularity": rectangularity, "edgeStrength": edge_strength,
        "edgeContinuity": edge_continuity, "cornerSharpness": corner_sharpness,
        "perspectiveConsistency": perspective_consistency, "whitePageProbability": white_prob,
        "textureScore": texture, "borderContrast": border_contrast, "contourConfidence": contour_confidence,
    }
    geometry_score = float(sum(parts[k] * weights[k] for k in weights))
    return {**parts, "geometryScore": round(geometry_score, 2), "areaRatio": round(area / float(iw * ih), 4)}


# =============================================================================
# Stage 3 — per-candidate template registration
# =============================================================================


def score_candidate_registration(img: np.ndarray, quad: np.ndarray, template: dict) -> dict:
    W, H = int(template["canonicalWidth"]), int(template["canonicalHeight"])
    dst = np.array([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], dtype="float32")
    try:
        matrix = cv2.getPerspectiveTransform(quad.astype(np.float32), dst)
        warped = cv2.warpPerspective(img, matrix, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    except Exception:
        return {"registrationScore": 0.0, "warped": None, "fiducialsFound": 0, "registrationErrorPx": None}

    refined, found, corner_diag = verify_and_refine_corners(warped, template)
    fiducials_found = len(found or {})
    lock = warp_lock_score(refined if refined is not None else warped, template)

    dists = [
        v.get("distancePx")
        for v in (corner_diag.get("perCorner") or {}).values()
        if isinstance(v, dict) and isinstance(v.get("distancePx"), (int, float))
    ]
    reg_err = float(sum(dists) / len(dists)) if dists else None

    fiducial_score = float(np.clip(fiducials_found / 4.0 * 100.0, 0, 100))
    # Lower error -> higher score; saturate at 40px (beyond that, treat as 0).
    reg_err_score = float(np.clip(100.0 - (reg_err or 40.0) / 40.0 * 100.0, 0, 100))
    lock_score = float(np.clip(lock * 100.0, 0, 100))

    src_w = float(np.linalg.norm(quad[1] - quad[0]) + np.linalg.norm(quad[2] - quad[3])) / 2.0
    src_h = float(np.linalg.norm(quad[3] - quad[0]) + np.linalg.norm(quad[2] - quad[1])) / 2.0
    src_aspect = min(src_w, src_h) / max(src_w, src_h) if max(src_w, src_h) > 0 else 0.0
    target_aspect = min(W, H) / max(W, H)
    aspect_match = float(np.clip(100.0 - abs(src_aspect - target_aspect) / target_aspect * 100.0, 0, 100))

    # Bubble-grid alignment proxy: expects moderate ink density across the
    # question-grid band of the warped canvas (crude, cheap stand-in for a
    # full bubble read — Stage 3 must stay fast enough to run per-candidate).
    grid_gray = to_gray(warped)
    band = grid_gray[int(H * 0.22) : int(H * 0.95), int(W * 0.03) : int(W * 0.97)]
    ink_frac = float(np.mean(band < 150)) if band.size else 0.0
    bubble_grid_score = float(np.clip(100.0 - abs(ink_frac - 0.08) / 0.08 * 60.0, 0, 100))

    weights = {"fiducial": 0.35, "regErr": 0.30, "lock": 0.20, "aspect": 0.05, "bubbleGrid": 0.10}
    registration_score = (
        fiducial_score * weights["fiducial"]
        + reg_err_score * weights["regErr"]
        + lock_score * weights["lock"]
        + aspect_match * weights["aspect"]
        + bubble_grid_score * weights["bubbleGrid"]
    )
    return {
        "registrationScore": round(float(registration_score), 2),
        "warped": refined if refined is not None else warped,
        "fiducialsFound": fiducials_found,
        "foundCorners": found or {},
        "registrationErrorPx": round(reg_err, 2) if reg_err is not None else None,
        "warpLock": round(float(lock), 4),
        "aspectRatioMatchScore": round(aspect_match, 1),
        "bubbleGridScore": round(bubble_grid_score, 1),
        "cornerDiag": corner_diag,
    }


# =============================================================================
# Stage 6 — debug visualization
# =============================================================================


def _draw_candidate_debug(img: np.ndarray, cand: dict, rank: int) -> np.ndarray:
    canvas = img.copy()
    quad = cand["quad"].astype(int)
    accepted = cand.get("accepted", False)
    color = (0, 200, 0) if accepted else (60, 60, 230)
    cv2.polylines(canvas, [quad.reshape(-1, 1, 2)], True, color, 5)
    for (x, y) in quad:
        cv2.circle(canvas, (int(x), int(y)), 10, color, -1)
    lines = [
        f"#{rank} methods={'+'.join(cand.get('methods', []))}",
        f"geometry={cand.get('geometryScore', 0):.1f} registration={cand.get('registrationScore', 'n/a')}",
        f"combined={cand.get('combinedScore', 0):.1f} {'ACCEPTED' if accepted else cand.get('rejectReason', 'not chosen')}",
    ]
    y0 = 40
    for line in lines:
        cv2.putText(canvas, line, (15, y0), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 0, 0), 4, cv2.LINE_AA)
        cv2.putText(canvas, line, (15, y0), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2, cv2.LINE_AA)
        y0 += 34
    return canvas


def _save_debug_overlays(img: np.ndarray, candidates: list[dict], debug_dir: str) -> None:
    try:
        os.makedirs(debug_dir, exist_ok=True)
        for i, cand in enumerate(candidates, start=1):
            overlay = _draw_candidate_debug(img, cand, i)
            cv2.imwrite(os.path.join(debug_dir, f"candidate_{i:02d}.jpg"), overlay, [cv2.IMWRITE_JPEG_QUALITY, 90])
        summary = img.copy()
        for cand in candidates:
            quad = cand["quad"].astype(int)
            color = (0, 200, 0) if cand.get("accepted") else (60, 60, 230)
            cv2.polylines(summary, [quad.reshape(-1, 1, 2)], True, color, 3)
        cv2.imwrite(os.path.join(debug_dir, "00_all_candidates.jpg"), summary, [cv2.IMWRITE_JPEG_QUALITY, 90])
    except Exception as exc:
        try:
            print(f"[camera-localize] debug overlay save failed: {exc}", file=sys.stderr)
        except Exception:
            pass


# =============================================================================
# Extra candidate source: the existing proven cascade (ArUco / SIFT feature
# registration / document+corners), read-only. It stays in the ensemble
# rather than being thrown out — on a well-lit, well-framed capture it's
# already highly precise (a from-scratch contour search built for this
# module could not match its accuracy on a known-good sample: 6.5px vs
# ~5.7px average registration error, verified during development), and only
# LOSES the ranking when its own confidence signals (aligned/cornersOk/
# warpLock) are genuinely weak — exactly the busy-background-confusion case
# that caused the original production bug. Never modifies detector.py or
# scanner.py; calls their existing public functions like any other caller.
# =============================================================================


def _legacy_cascade_candidate(img: np.ndarray, template: dict) -> Optional[dict]:
    try:
        from .scanner import _localize_best_orientation
    except Exception:
        return None
    try:
        best = _localize_best_orientation(img, template)
        loc = best[0] if best else None
    except Exception:
        loc = None
    if not loc or not loc.get("ok") or loc.get("warped") is None:
        return None

    warped = loc["warped"]
    aligned = bool(loc.get("aligned"))
    soft = bool(loc.get("softCornerFallback"))
    found = loc.get("foundCorners") or {}
    corners_ok = (not soft) and len(found) >= 4
    warp_lock = float(loc.get("warpLock") if loc.get("warpLock") is not None else 0.0)
    corner_diag = (loc.get("diagnostics") or {}).get("corners") or {}

    dists = [
        v.get("distancePx")
        for v in (corner_diag.get("perCorner") or {}).values()
        if isinstance(v, dict) and isinstance(v.get("distancePx"), (int, float))
    ]
    reg_err = float(sum(dists) / len(dists)) if dists else None

    fiducial_score = float(np.clip(len(found) / 4.0 * 100.0, 0, 100))
    reg_err_score = float(np.clip(100.0 - (reg_err if reg_err is not None else 40.0) / 40.0 * 100.0, 0, 100))
    lock_score = float(np.clip(warp_lock * 100.0, 0, 100))
    # No independent aspect/bubble-grid measurement for this path (it warps
    # straight to canonical size by construction) — treat as neutral.
    registration_score = fiducial_score * 0.35 + reg_err_score * 0.30 + lock_score * 0.20 + 100.0 * 0.05 + 70.0 * 0.10

    # Geometry score: this candidate skips Stage 1/2's pixel-level contour
    # scoring (it isn't built from one), so use its own confidence signals
    # as a comparable proxy on the same 0..100 scale, conservatively capped
    # below a perfect score so a strong NEW-pipeline candidate with real
    # corroborating evidence can still outrank a weak legacy result.
    geometry_proxy = float(np.clip(
        (30.0 if aligned else 0.0) + (30.0 if corners_ok else 0.0) + warp_lock * 40.0, 0, 95,
    ))

    h, w = warped.shape[:2]
    quad_for_debug = np.array([[2, 2], [w - 3, 2], [w - 3, h - 3], [2, h - 3]], dtype=np.float32)

    return {
        "quad": quad_for_debug,
        "methods": [f"legacy-cascade:{loc.get('method') or 'unknown'}"],
        "agreement": 1,
        "geometryScore": round(geometry_proxy, 2),
        "registrationScore": round(registration_score, 2),
        "combinedScore": round(0.35 * geometry_proxy + 0.65 * registration_score, 2),
        "warped": warped,
        "fiducialsFound": len(found),
        "foundCorners": found,
        "registrationErrorPx": round(reg_err, 2) if reg_err is not None else None,
        "warpLock": round(warp_lock, 4),
        "cornerDiag": corner_diag,
        "areaRatio": None,
        "aligned": aligned,
        "cornersOk": corners_ok,
        "legacyMethod": loc.get("method"),
        "_isLegacy": True,
    }


# =============================================================================
# Stages 4 + 5 — ranking and accept/reject entry point
# =============================================================================


def localize_camera_document(
    img: np.ndarray,
    template: dict,
    *,
    debug_dir: Optional[str] = None,
    accept_threshold: float = CANDIDATE_ACCEPT_THRESHOLD,
    fast_mode: bool = False,
) -> dict:
    """Full Stage 1-6 pipeline. Never falls back to the largest contour or
    the image bounds — if nothing clears `accept_threshold`, returns
    ok=False and a guidance message instead of a warp.

    `fast_mode`: skips the 5 new contour-search candidate generators
    (adaptive-threshold/Canny/morphology/edge-density/Hough — measured
    ~0.85-11s combined depending on image complexity, far too slow for a
    live camera loop polling every ~400ms) and keeps only the cheap
    paper-segmentation/document-contour generators plus the legacy cascade.
    Intended for the live peek loop only — the real accept/reject decision
    (the gating quick-check, and camera-prep) should always run with the
    full ensemble (fast_mode=False), where the client already budgets up to
    15s and getting it right matters far more than latency.
    """
    t0 = time.time()
    ih, iw = img.shape[:2]
    gray = to_gray(img)

    raw_candidates = generate_candidates(img, template, fast_mode=fast_mode)

    # Stage 2 on every NEW-pipeline candidate.
    for cand in raw_candidates:
        cand.update(score_candidate_geometry(img, gray, cand["quad"], cand["agreement"]))

    # Stage 3 only on the top-K by geometry score — registration is the
    # expensive step (a full perspective warp + corner search per candidate).
    raw_candidates.sort(key=lambda c: c["geometryScore"], reverse=True)
    top_k_n = 2 if fast_mode else TOP_K_FOR_REGISTRATION
    top_k = raw_candidates[:top_k_n]
    for cand in top_k:
        cand.update(score_candidate_registration(img, cand["quad"], template))
        cand["combinedScore"] = round(0.35 * cand["geometryScore"] + 0.65 * cand["registrationScore"], 2)
    for cand in raw_candidates[top_k_n:]:
        cand["registrationScore"] = None
        cand["warped"] = None
        cand["combinedScore"] = round(cand["geometryScore"] * 0.35, 2)  # never registered — can't rank highly

    # The proven existing cascade always gets a seat at the table too — see
    # the module-level comment above _legacy_cascade_candidate for why.
    legacy = _legacy_cascade_candidate(img, template)
    if legacy is not None:
        raw_candidates.append(legacy)

    if not raw_candidates:
        if debug_dir:
            _save_debug_overlays(img, [], debug_dir)
        return {
            "ok": False,
            "status": "searching",
            "message": "Align the sheet — no page edges detected.",
            "warped": None,
            "candidates": [],
            "chosenMethod": None,
            "computeSeconds": round(time.time() - t0, 3),
        }

    # Stage 4 — rank.
    raw_candidates.sort(key=lambda c: c["combinedScore"], reverse=True)
    best = raw_candidates[0]

    accepted = best["combinedScore"] >= accept_threshold and best.get("warped") is not None
    best["accepted"] = accepted
    if not accepted:
        best["rejectReason"] = (
            f"combinedScore {best['combinedScore']:.1f} < threshold {accept_threshold:.1f}"
        )
    for cand in raw_candidates[1:]:
        cand["accepted"] = False
        cand["rejectReason"] = cand.get("rejectReason") or "not top-ranked"

    if debug_dir:
        _save_debug_overlays(img, raw_candidates, debug_dir)

    log_candidates = [
        {
            "methods": c["methods"], "agreement": c["agreement"],
            "geometryScore": c.get("geometryScore"), "registrationScore": c.get("registrationScore"),
            "combinedScore": c.get("combinedScore"), "accepted": c.get("accepted", False),
            "registrationErrorPx": c.get("registrationErrorPx"), "fiducialsFound": c.get("fiducialsFound"),
            "areaRatio": c.get("areaRatio"),
        }
        for c in raw_candidates
    ]

    if not accepted:
        # Stage 5 — never crop on a low-confidence best candidate.
        reason = best.get("rejectReason", "low confidence")
        fiducials = best.get("fiducialsFound")
        if fiducials is not None and fiducials < 4:
            message = "Align sheet — fit all 4 corners in frame."
        elif best.get("areaRatio", 1.0) < 0.35:
            message = "Move closer."
        else:
            message = "Hold steady — align the sheet, then try again."
        return {
            "ok": False,
            "status": "quality-low",
            "message": message,
            "warped": None,
            "candidates": log_candidates,
            "chosenMethod": None,
            "rejectReason": reason,
            "computeSeconds": round(time.time() - t0, 3),
        }

    return {
        "ok": True,
        "status": "ready",
        "message": "OMR Sheet Detected",
        "warped": best["warped"],
        "candidates": log_candidates,
        "chosenMethod": "+".join(best["methods"]),
        "combinedScore": best["combinedScore"],
        "registrationErrorPx": best.get("registrationErrorPx"),
        "warpLock": best.get("warpLock"),
        "fiducialsFound": best.get("fiducialsFound"),
        "foundCorners": best.get("foundCorners") or {},
        "cornerDiag": best.get("cornerDiag"),
        "aligned": best.get("aligned", True),
        "cornersOk": best.get("cornersOk", best.get("fiducialsFound", 0) >= 4),
        "computeSeconds": round(time.time() - t0, 3),
    }
