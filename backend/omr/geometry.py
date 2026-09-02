"""Quad/point geometry helpers shared by DocumentDetector, PerspectiveCorrection
and TemplateAlignment. No image processing here — pure coordinate math.
"""

from __future__ import annotations

import cv2
import numpy as np

Quad = np.ndarray  # shape (4, 2), float32, order: tl, tr, br, bl


def order_quad_points(pts) -> Quad:
    """Sorts four arbitrary points into tl, tr, br, bl order — detection
    (contour corners) and manual input (teacher-dragged handles) both hand
    in points in whatever order they happen to come, this is the one place
    that canonicalizes it."""
    arr = np.asarray(pts, dtype=np.float32).reshape(4, 2)
    s = arr.sum(axis=1)
    diff = np.diff(arr, axis=1).reshape(-1)
    ordered = np.zeros((4, 2), dtype=np.float32)
    ordered[0] = arr[np.argmin(s)]  # tl: smallest x+y
    ordered[2] = arr[np.argmax(s)]  # br: largest x+y
    ordered[1] = arr[np.argmin(diff)]  # tr: smallest y-x
    ordered[3] = arr[np.argmax(diff)]  # bl: largest y-x
    return ordered


def quad_area(quad: Quad) -> float:
    return float(cv2.contourArea(quad.astype(np.float32)))


def quad_fill_fraction(quad: Quad | None, frame_w: int, frame_h: int) -> float:
    """Fraction of the camera frame the document quad covers, 0..1."""
    if quad is None or frame_w <= 0 or frame_h <= 0:
        return 0.0
    return float(np.clip(quad_area(quad) / float(frame_w * frame_h), 0.0, 1.0))


def quad_perimeter(quad: Quad) -> float:
    return float(cv2.arcLength(quad.astype(np.float32), True))


def is_roughly_rectangular(quad: Quad, *, min_angle_deg: float = 65.0, max_angle_deg: float = 115.0) -> bool:
    """A document should read as roughly a rectangle even under perspective
    skew — rejects contours that happened to have 4 corners but are actually
    a sliver, an L-shape's convex hull, etc."""
    pts = quad.astype(np.float64)

    def _angle(a, b, c) -> float:
        v1, v2 = a - b, c - b
        n1, n2 = np.linalg.norm(v1), np.linalg.norm(v2)
        if n1 < 1e-6 or n2 < 1e-6:
            return 90.0
        cos_a = float(np.dot(v1, v2) / (n1 * n2))
        return float(np.degrees(np.arccos(np.clip(cos_a, -1.0, 1.0))))

    angles = [
        _angle(pts[3], pts[0], pts[1]),
        _angle(pts[0], pts[1], pts[2]),
        _angle(pts[1], pts[2], pts[3]),
        _angle(pts[2], pts[3], pts[0]),
    ]
    return all(min_angle_deg <= a <= max_angle_deg for a in angles)


def touches_frame_border(
    quad: Quad,
    frame_w: int,
    frame_h: int,
    *,
    margin_frac: float = 0.008,
    min_area_frac_to_allow_edge: float = 0.42,
    document_area_frac: float | None = None,
) -> bool:
    """True when the quad's corners sit on (or past) the photo's own edges.

    Teachers often frame the sheet tightly so one edge touches the preview
    border — that is still a valid capture. Reject only when the quad looks
    like the whole frame (very large area with most edges touching) or when a
    small partial contour happens to graze a border.
    """
    tol = max(2.0, margin_frac * min(frame_w, frame_h))
    xs, ys = quad[:, 0], quad[:, 1]
    edge_hits = [
        xs.min() <= tol,
        ys.min() <= tol,
        xs.max() >= frame_w - 1 - tol,
        ys.max() >= frame_h - 1 - tol,
    ]
    doc_frac = (
        float(document_area_frac)
        if document_area_frac is not None
        else quad_area(quad) / float(max(frame_w * frame_h, 1))
    )
    if doc_frac >= min_area_frac_to_allow_edge:
        # A large, rectangular sheet may legitimately touch 1–2 preview edges.
        return sum(edge_hits) >= 3
    return any(edge_hits)


def perspective_matrix(src_quad: Quad, dst_w: int, dst_h: int) -> np.ndarray:
    dst = np.array([[0, 0], [dst_w - 1, 0], [dst_w - 1, dst_h - 1], [0, dst_h - 1]], dtype=np.float32)
    return cv2.getPerspectiveTransform(src_quad.astype(np.float32), dst)


def scale_quad(quad: Quad, from_w: int, from_h: int, to_w: int, to_h: int) -> Quad:
    """Rescales a quad detected on a downscaled/working-resolution image
    back to full-resolution photo coordinates."""
    sx, sy = to_w / float(from_w), to_h / float(from_h)
    out = quad.copy()
    out[:, 0] *= sx
    out[:, 1] *= sy
    return out


def normalize_quad(quad: Quad, frame_w: int, frame_h: int) -> list[list[float]]:
    """Photo-pixel quad -> normalized 0..1 [tl,tr,br,bl], the shape the
    mobile overlay draws directly against the preview frame."""
    return [[round(float(x) / frame_w, 5), round(float(y) / frame_h, 5)] for x, y in quad]


def denormalize_quad(points: list[list[float]], frame_w: int, frame_h: int) -> Quad:
    """Inverse of normalize_quad — used for the manual-corner-adjustment
    path, where the client sends back normalized points it let the teacher
    drag on screen."""
    return np.array([[x * frame_w, y * frame_h] for x, y in points], dtype=np.float32)
