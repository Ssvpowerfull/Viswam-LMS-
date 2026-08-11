"""
Camera-only document scanning pipeline (Adobe Scan / Microsoft Lens style).

Used EXCLUSIVELY by the live camera capture workflow (peek / quick-check /
camera scan-preview). The gallery/upload OMR path never imports this module.

Produces a tight, perspective-corrected, whitened sheet JPEG that can be
fed into the existing unchanged `scan()` / upload recognition pipeline.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
from typing import Any, Optional

import cv2
import numpy as np

from .debug_stages import StageDumper, make_dump_dir
from .detector import (
    find_document_quad,
    find_paper_quad,
    localize_sheet,
    order_quad_points,
    verify_and_refine_corners,
    warp_lock_score,
)
from .preprocess import (
    auto_white_balance,
    clahe_enhance,
    detect_glare_mask,
    local_contrast_enhance,
    morphological_clean,
    remove_shadows,
    suppress_glare,
    to_gray,
)
from .quality import laplacian_variance
from .template_loader import bubble_radius_px, load_template, read_image_any, template_size

CAMERA_QUALITY_ERROR = 'Scan quality is too low. Please scan again.'

# Camera-only gates (do not touch upload constants).
_MIN_BLUR_VAR = 25.0
_MIN_BRIGHTNESS = 65.0
_MAX_BRIGHTNESS = 250.0
_MIN_WARP_LOCK = 0.45
_MIN_BUBBLE_DIAMETER_PX = 8.0
_MIN_SHORT_SIDE = 700
# Coverage is scored, not a hard gate. Tiny islands only matter when corners
# were NOT locked — if all four corners are found, coverage alone must never
# reject (camera zoom / framing handles making the sheet larger).
COVERAGE_HARD_FLOOR = 0.28
# Combined 0..100 quality must clear this to auto-capture / run OMR. Kept in
# line with scanner.py's own soft-only floor (qscore < 40 is a warning, not a
# reject, downstream) — this pre-decode gate should only stop captures the
# decode step has no chance on, not ones it can still work with.
MIN_COMBINED_QUALITY = 38.0
# Kept for callers that still import the old name — no longer a hard reject.
MIN_SHEET_FILL_FRAC = 0.60


def quad_fill_fraction(quad, img_w: int, img_h: int) -> float:
    """Fraction of the camera frame covered by the document quad (0..1)."""
    if quad is None or img_w <= 0 or img_h <= 0:
        return 0.0
    pts = np.asarray(quad, dtype=np.float32).reshape(-1, 2)
    if pts.shape[0] < 4:
        return 0.0
    area = float(cv2.contourArea(pts))
    return float(np.clip(area / float(img_w * img_h), 0.0, 1.0))


def quad_geometry_metrics(quad, img_w: int, img_h: int) -> Optional[dict]:
    """
    Pre-warp geometric diagnostics for a detected document quad (corner
    coordinates, area ratio, perspective/keystone angle) — used to log
    exactly what localization found, not just describe it.
    """
    if quad is None:
        return None
    try:
        pts = order_quad_points(quad).astype(float)  # tl, tr, br, bl
    except Exception:
        return None

    def _interior_angle(a, b, c) -> float:
        v1, v2 = a - b, c - b
        n1, n2 = np.linalg.norm(v1), np.linalg.norm(v2)
        if n1 < 1e-6 or n2 < 1e-6:
            return 90.0
        cos_a = float(np.dot(v1, v2) / (n1 * n2))
        return float(np.degrees(np.arccos(np.clip(cos_a, -1.0, 1.0))))

    angles = [
        _interior_angle(pts[3], pts[0], pts[1]),  # at tl
        _interior_angle(pts[0], pts[1], pts[2]),  # at tr
        _interior_angle(pts[1], pts[2], pts[3]),  # at br
        _interior_angle(pts[2], pts[3], pts[0]),  # at bl
    ]
    # 0deg = perfect rectangle; larger = more keystone/perspective skew.
    perspective_angle = max(abs(a - 90.0) for a in angles)
    area = float(cv2.contourArea(pts.astype(np.float32)))
    area_ratio = area / float(max(img_w * img_h, 1))
    names = ('tl', 'tr', 'br', 'bl')
    return {
        'corners': {n: [round(float(x), 1), round(float(y), 1)] for n, (x, y) in zip(names, pts)},
        'cornerAnglesDeg': [round(a, 1) for a in angles],
        'perspectiveAngleDeg': round(perspective_angle, 1),
        'areaRatio': round(area_ratio, 4),
    }


def registration_error_px(corner_diag: Optional[dict]) -> Optional[float]:
    """Mean pixel distance between where each registration square was
    expected (template-projected) vs actually detected, post-warp — the
    template alignment error. None when no per-corner diagnostics exist."""
    if not corner_diag:
        return None
    per_corner = corner_diag.get('perCorner') or {}
    dists = [
        v.get('distancePx')
        for v in per_corner.values()
        if isinstance(v, dict) and isinstance(v.get('distancePx'), (int, float))
    ]
    if not dists:
        return None
    return float(sum(dists) / len(dists))


def log_camera_metrics(stage: str, **fields) -> dict:
    """Single structured [omr-metrics] line — corner coords, dimensions,
    warpLock, localization confidence, area ratio, perspective angle,
    template registration error — for every camera scan, pass or fail."""
    payload = {'stage': stage, **fields}
    try:
        print(f'[omr-metrics] {json.dumps(payload, default=str)}', file=sys.stderr)
    except Exception:
        pass
    return payload


def validate_document_quad(
    quad,
    img_w: int,
    img_h: int,
    *,
    edge_margin_frac: float = 0.01,
    min_area_ratio: float = 0.05,
    max_area_ratio: float = 0.995,
) -> dict:
    """
    Hard-reject a detected "document" quad that is actually just the photo's
    own frame — the classic failure where boundary detection gives up and
    falls back to treating the whole camera frame as the page, background
    and all. A genuine paper boundary always has *some* visible margin
    (desk, hand, background) around it; the frame's own four corners never do.

    Checks, in order:
      1/2. quad corners coincide with the image's own corners
      3/4/5. contour touches all four edges / bounding box == full image /
             no margin from the border
      6.   area ratio ~1.0 (contour == full frame, no distinguishable paper
           boundary — background regions, not a document edge)
    Plus reports contour solidity, rectangularity, perimeter ratio, and
    per-edge border margins for anything that DOES pass, so a caller can log
    or threshold on them.
    """
    result: dict[str, Any] = {
        'valid': False,
        'reason': 'no-quad',
        'borderMarginPx': None,
        'areaRatio': None,
        'perimeterRatio': None,
        'rectangularity': None,
        'solidity': None,
        'cornerDistToFrameCornerPx': None,
    }
    if quad is None or img_w <= 0 or img_h <= 0:
        return result
    try:
        pts = order_quad_points(quad).astype(np.float64)  # tl, tr, br, bl
    except Exception:
        return result

    frame_corners = np.array(
        [[0, 0], [img_w - 1, 0], [img_w - 1, img_h - 1], [0, img_h - 1]], dtype=np.float64,
    )
    corner_dists = [float(np.linalg.norm(pts[i] - frame_corners[i])) for i in range(4)]
    result['cornerDistToFrameCornerPx'] = [round(d, 2) for d in corner_dists]

    tol_px = max(2.0, edge_margin_frac * min(img_w, img_h))

    # 1 & 2: quad corners coincide with the image's own corners.
    if max(corner_dists) <= tol_px:
        result['reason'] = 'quad-is-full-frame'
        return result

    left = float(min(p[0] for p in pts))
    right = float(img_w - 1 - max(p[0] for p in pts))
    top = float(min(p[1] for p in pts))
    bottom = float(img_h - 1 - max(p[1] for p in pts))
    result['borderMarginPx'] = {
        'left': round(left, 1), 'right': round(right, 1), 'top': round(top, 1), 'bottom': round(bottom, 1),
    }
    # 3, 4, 5: touches all four edges / bounding box == full image / no margin.
    if min(left, right, top, bottom) <= tol_px and max(corner_dists) <= tol_px * 3:
        result['reason'] = 'no-frame-margin'
        return result

    area = float(cv2.contourArea(pts.astype(np.float32)))
    area_ratio = area / float(img_w * img_h)
    result['areaRatio'] = round(area_ratio, 4)
    # 6: area ~= full frame — a boundary that isn't really distinguishing
    # paper from background, even if it isn't pinned exactly to the corners.
    if area_ratio > max_area_ratio:
        result['reason'] = 'area-equals-frame'
        return result
    if area_ratio < min_area_ratio:
        result['reason'] = 'area-too-small'
        return result

    perim = float(cv2.arcLength(pts.astype(np.float32), True))
    frame_perim = 2.0 * (img_w + img_h)
    result['perimeterRatio'] = round(perim / float(frame_perim), 4) if frame_perim > 0 else None

    rect = cv2.minAreaRect(pts.astype(np.float32))
    rect_area = float(rect[1][0]) * float(rect[1][1])
    result['rectangularity'] = round(float(np.clip(area / rect_area, 0.0, 1.0)), 4) if rect_area > 1e-3 else 0.0

    hull = cv2.convexHull(pts.astype(np.float32))
    hull_area = float(cv2.contourArea(hull))
    result['solidity'] = round(float(np.clip(area / hull_area, 0.0, 1.0)), 4) if hull_area > 1e-3 else 0.0

    result['valid'] = True
    result['reason'] = None
    return result


def draw_quad_debug(
    img_bgr,
    quad,
    *,
    accepted: bool,
    reason: Optional[str] = None,
) -> np.ndarray:
    """Raw frame + detected contour + accept/reject verdict, for visual
    proof that a rejected quad really was the frame, not a paper edge."""
    canvas = img_bgr.copy()
    color = (0, 200, 0) if accepted else (0, 0, 255)
    if quad is not None:
        try:
            pts = order_quad_points(quad).astype(int)
            cv2.polylines(canvas, [pts.reshape(-1, 1, 2)], True, color, 6)
            for (x, y) in pts:
                cv2.circle(canvas, (int(x), int(y)), 12, color, -1)
        except Exception:
            pass
    label = 'ACCEPTED' if accepted else f'REJECTED: {reason or "unknown"}'
    h = canvas.shape[0]
    font_scale = max(0.8, h / 1600.0)
    thickness = max(2, int(font_scale * 2))
    cv2.putText(
        canvas, label, (20, int(50 * font_scale)), cv2.FONT_HERSHEY_SIMPLEX,
        font_scale, (0, 0, 0), thickness + 3, cv2.LINE_AA,
    )
    cv2.putText(
        canvas, label, (20, int(50 * font_scale)), cv2.FONT_HERSHEY_SIMPLEX,
        font_scale, color, thickness, cv2.LINE_AA,
    )
    return canvas


def coverage_score(fill_fraction: float | None) -> float:
    """
    Document coverage → 0..100.
      >=85% Excellent, 70–85% Good, 60–70% Acceptable, <60% Poor.
    """
    if fill_fraction is None:
        return 70.0  # unknown — don't punish
    f = float(fill_fraction)
    if f >= 0.85:
        return 100.0
    if f >= 0.70:
        return 85.0 + (f - 0.70) / 0.15 * 15.0
    if f >= 0.60:
        return 70.0 + (f - 0.60) / 0.10 * 15.0
    if f >= COVERAGE_HARD_FLOOR:
        return 40.0 + (f - COVERAGE_HARD_FLOOR) / (0.60 - COVERAGE_HARD_FLOOR) * 30.0
    return float(np.clip(f / COVERAGE_HARD_FLOOR * 35.0, 0.0, 35.0))


def _score_blur_focus(blur_var: float) -> float:
    if blur_var >= 120:
        return 100.0
    if blur_var >= _MIN_BLUR_VAR:
        return float(np.clip(55 + (blur_var - _MIN_BLUR_VAR) * 0.55, 55, 99))
    return float(np.clip(blur_var / max(_MIN_BLUR_VAR, 1.0) * 50, 0, 50))


def _score_brightness(brightness: float) -> float:
    if brightness < _MIN_BRIGHTNESS:
        return float(np.clip(brightness / _MIN_BRIGHTNESS * 40, 0, 40))
    if brightness > _MAX_BRIGHTNESS:
        return 45.0
    ideal = 200.0
    return float(np.clip(100.0 - abs(brightness - ideal) * 0.4, 40, 100))


def _score_contrast(contrast: float) -> float:
    # Clean sheet std often ~35–70 after mild enhance.
    if contrast < 15:
        return float(np.clip(contrast / 15.0 * 40, 0, 40))
    if contrast > 90:
        return 70.0
    return float(np.clip(55 + (contrast - 15) * 0.7, 55, 100))


def _score_corners(corners_ok: bool, warp_lock: float) -> float:
    lock = float(np.clip(warp_lock, 0.0, 1.0))
    if corners_ok:
        return float(np.clip(75 + lock * 25, 75, 100))
    return float(np.clip(lock * 70, 0, 70))


def _score_perspective(aligned: bool, warp_lock: float) -> float:
    lock = float(np.clip(warp_lock, 0.0, 1.0))
    if aligned and lock >= 0.55:
        return float(np.clip(80 + lock * 20, 80, 100))
    if aligned:
        return float(np.clip(55 + lock * 30, 55, 85))
    return float(np.clip(lock * 50, 0, 50))


def _score_bubble_resolution(diameter_px: float, short_side: int) -> float:
    if diameter_px < _MIN_BUBBLE_DIAMETER_PX:
        return float(np.clip(diameter_px / _MIN_BUBBLE_DIAMETER_PX * 40, 0, 40))
    if short_side < _MIN_SHORT_SIDE:
        return 50.0
    if diameter_px >= 18:
        return 100.0
    return float(np.clip(60 + (diameter_px - _MIN_BUBBLE_DIAMETER_PX) * 4, 60, 100))


def _paper_whiten(gray: np.ndarray, target: float = 235.0) -> np.ndarray:
    paper = float(np.percentile(gray, 90))
    if paper < 120:
        return gray
    # Cap lift — avoid bleaching midtones / bubble rings.
    scale = float(np.clip(target / paper, 1.0, 1.25))
    out = gray.astype(np.float32) * scale
    out = np.where(gray < 110, gray.astype(np.float32), out)
    return np.clip(out, 0, 255).astype(np.uint8)


def _contrast_stretch(gray: np.ndarray, lo_pct: float = 1.5, hi_pct: float = 98.5) -> np.ndarray:
    lo = float(np.percentile(gray, lo_pct))
    hi = float(np.percentile(gray, hi_pct))
    if hi <= lo + 1:
        return gray
    scaled = (gray.astype(np.float32) - lo) * (255.0 / (hi - lo))
    return np.clip(scaled, 0, 255).astype(np.uint8)


def _gamma(gray: np.ndarray, gamma: float = 1.12) -> np.ndarray:
    inv = 1.0 / max(0.1, float(gamma))
    table = np.array([((i / 255.0) ** inv) * 255.0 for i in range(256)], dtype=np.uint8)
    return cv2.LUT(gray, table)


def enhance_camera_document(bgr: np.ndarray) -> dict[str, Any]:
    """
    Mild document cleanup on an already perspective-corrected sheet.

    Intentionally gentler than a binary "scan filter" — heavy whitening /
    CLAHE / sharpen made bubble rings faint and inconsistent (see camera
    screenshots). Goal: look like a clear phone photo of a flat sheet, close
    to what the working gallery/upload path already receives.
    """
    balanced = auto_white_balance(bgr) if bgr.ndim == 3 else bgr
    if balanced.ndim == 3:
        ycrcb = cv2.cvtColor(balanced, cv2.COLOR_BGR2YCrCb)
        y, cr, cb = cv2.split(ycrcb)
    else:
        y, cr, cb = balanced, None, None

    glare_mask, glare_frac = detect_glare_mask(y)
    deglared = suppress_glare(y, glare_mask) if glare_frac > 0 else y
    # Gentle illumination flatten only — keep absolute ink darkness.
    shadow = remove_shadows(deglared, kernel_size=35)
    # Soft paper lift (not bleach).
    whitened = _paper_whiten(shadow, target=235.0)
    # Light local contrast — avoid halo / blotchy bubbles.
    clahed = clahe_enhance(whitened, clip_limit=1.6, tile=8)
    cleaned = cv2.GaussianBlur(clahed, (3, 3), 0)
    sharpened = local_contrast_enhance(cleaned, amount=0.18)

    # Debug-only binary (not used as the preview / OMR input).
    blurred = cv2.GaussianBlur(sharpened, (5, 5), 0)
    binary = cv2.adaptiveThreshold(
        blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 51, 9,
    )
    morph = morphological_clean(binary)

    if cr is not None and cb is not None:
        # Keep natural colour; tiny desat only.
        cr_n = cv2.addWeighted(cr, 0.85, np.full_like(cr, 128), 0.15, 0)
        cb_n = cv2.addWeighted(cb, 0.85, np.full_like(cb, 128), 0.15, 0)
        final_bgr = cv2.cvtColor(cv2.merge([sharpened, cr_n, cb_n]), cv2.COLOR_YCrCb2BGR)
    else:
        final_bgr = cv2.cvtColor(sharpened, cv2.COLOR_GRAY2BGR)

    return {
        'finalBgr': final_bgr,
        'shadowRemoved': shadow,
        'whitened': whitened,
        'enhanced': sharpened,
        'binary': binary,
        'cleaned': morph,
        'glareFraction': round(float(glare_frac), 4),
        'inkGray': deglared,
    }


def _make_trace_dir(image_path: str, output_path: Optional[str]) -> str:
    """Always-on execution trace directory (separate from the opt-in
    OMR_DEBUG_DUMP StageDumper) — one per scan, so the exact bytes at each
    pipeline stage can be inspected and hash-verified after the fact."""
    base = os.path.dirname(os.path.abspath(output_path)) if output_path else os.path.dirname(os.path.abspath(image_path))
    stem = os.path.splitext(os.path.basename(output_path or image_path))[0] or 'scan'
    out = os.path.join(base, 'trace', stem)
    os.makedirs(out, exist_ok=True)
    return out


def _trace_stage(trace_dir: Optional[str], stage_name: str, image_bgr) -> Optional[dict]:
    """Write this stage's actual on-disk JPEG bytes and log dims + SHA-256 to
    stderr — proof of what image reached each step, not a description of it.
    `05_image_sent_to_omr`'s hash should be diffed against scan()'s own
    '[omr-trace] scan() input ... sha256=' log line (backend/omr/scanner.py)
    to confirm the OMR engine reads the exact bytes this pipeline produced."""
    if trace_dir is None or image_bgr is None:
        return None
    try:
        path = os.path.join(trace_dir, f'{stage_name}.jpg')
        out = image_bgr
        if out.ndim == 2:
            out = cv2.cvtColor(out, cv2.COLOR_GRAY2BGR)
        cv2.imwrite(path, out, [cv2.IMWRITE_JPEG_QUALITY, 95])
        with open(path, 'rb') as f:
            data = f.read()
        digest = hashlib.sha256(data).hexdigest()
        h, w = image_bgr.shape[:2]
        print(
            f'[omr-trace] {stage_name} file={path} dims={w}x{h} sha256={digest} bytes={len(data)}',
            file=sys.stderr,
        )
        return {
            'stage': stage_name, 'file': path, 'width': int(w), 'height': int(h),
            'sha256': digest, 'bytes': len(data),
        }
    except Exception as exc:
        try:
            print(f'[omr-trace] {stage_name} FAILED: {exc}', file=sys.stderr)
        except Exception:
            pass
        return None


def add_document_border(bgr: np.ndarray, margin_frac: float = 0.025) -> np.ndarray:
    """
    Pad a tightly-rectified sheet with a uniform near-white margin
    (camera-only post-step — the shared warp always maps the detected quad
    edge-to-edge with zero border, which crops registration squares flush
    against the frame and reads like a hard crop instead of a scan).

    Keeps the A4-ish aspect ratio intact (equal fraction on every side) and
    keeps all four registration squares fully inside the page, matching
    what a flatbed scan / Adobe Scan output looks like.
    """
    if bgr is None or margin_frac <= 0:
        return bgr
    h, w = bgr.shape[:2]
    pad_x = max(1, int(round(w * margin_frac)))
    pad_y = max(1, int(round(h * margin_frac)))
    return cv2.copyMakeBorder(
        bgr, pad_y, pad_y, pad_x, pad_x, cv2.BORDER_CONSTANT, value=(250, 250, 250),
    )


def _edge_map(gray: np.ndarray) -> np.ndarray:
    g = cv2.GaussianBlur(gray, (5, 5), 0)
    edges = cv2.Canny(g, 30, 100)
    soft = cv2.Canny(g, 15, 60)
    adapt = cv2.adaptiveThreshold(
        g, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 51, 7,
    )
    morph = cv2.morphologyEx(adapt, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    combined = cv2.bitwise_or(edges, soft)
    combined = cv2.bitwise_or(combined, morph)
    return cv2.dilate(combined, np.ones((5, 5), np.uint8), iterations=2)


def _validate_camera_sheet(
    warped_bgr: np.ndarray,
    *,
    template: dict,
    corners_ok: bool,
    aligned: bool,
    warp_lock: float,
    fill_fraction: float | None = None,
) -> tuple[bool, str, dict]:
    """
    Combined camera quality score (Adobe Scan style).

    Coverage is one weighted factor — never a sole reject reason when
    corners + sharpness + perspective + bubble size are strong.
    Hard floor only for tiny coverage (<~55%) where OMR cannot succeed.
    """
    gray = to_gray(warped_bgr)
    h, w = gray.shape[:2]
    blur = laplacian_variance(gray)
    brightness = float(np.mean(gray))
    contrast = float(np.std(gray))
    radius = bubble_radius_px(template)
    diameter = float(radius) * 2.0
    W, H = template_size(template)

    cov = coverage_score(fill_fraction)
    blur_s = _score_blur_focus(blur)
    bright_s = _score_brightness(brightness)
    contrast_s = _score_contrast(contrast)
    corner_s = _score_corners(corners_ok, warp_lock)
    persp_s = _score_perspective(aligned, warp_lock)
    bubble_s = _score_bubble_resolution(diameter, min(w, h))
    # Exposure: punish crushed blacks / clipped whites.
    under = float(np.mean(gray <= 35))
    over = float(np.mean(gray >= 250))
    exposure_s = float(np.clip(100.0 - under * 180 - over * 120, 0, 100))
    # Motion stability proxy: directional blur imbalance (same idea as quality.py).
    gx = cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3)
    ax, ay = float(np.mean(np.abs(gx))), float(np.mean(np.abs(gy)))
    ratio = max(ax, ay) / (min(ax, ay) + 1e-6) if max(ax, ay) > 1e-3 else 1.0
    motion_s = 100.0 if ratio < 2.0 or blur >= _MIN_BLUR_VAR * 1.2 else float(np.clip(100 - (ratio - 2) * 25, 20, 85))

    weights = {
        'coverage': 0.12,
        'blur': 0.16,
        'focus': 0.10,
        'corners': 0.16,
        'perspective': 0.12,
        'brightness': 0.08,
        'contrast': 0.06,
        'exposure': 0.06,
        'motion': 0.06,
        'bubble': 0.08,
    }
    parts = {
        'coverage': cov,
        'blur': blur_s,
        'focus': blur_s,
        'corners': corner_s,
        'perspective': persp_s,
        'brightness': bright_s,
        'contrast': contrast_s,
        'exposure': exposure_s,
        'motion': motion_s,
        'bubble': bubble_s,
    }
    combined = float(sum(parts[k] * weights[k] for k in weights))
    combined = float(np.clip(combined, 0, 100))

    scores = {
        'blurScore': round(blur, 1),
        'focusScore': round(blur_s, 1),
        'brightnessScore': round(brightness, 1),
        'contrastScore': round(contrast, 1),
        'warpLock': round(float(warp_lock), 3),
        'bubbleDiameterPx': round(diameter, 1),
        'resolution': [int(w), int(h)],
        'cornersOk': bool(corners_ok),
        'aligned': bool(aligned),
        'fillFraction': None if fill_fraction is None else round(float(fill_fraction), 4),
        'coverageScore': round(cov, 1),
        'combinedQuality': round(combined, 1),
        'partScores': {k: round(v, 1) for k, v in parts.items()},
    }

    # Absolute floors that cannot be rescued by a high combined score.
    # Coverage alone NEVER rejects when four corners are locked — framing/
    # zoom is the camera's job; OMR only needs a successful perspective warp.
    if (
        fill_fraction is not None
        and fill_fraction < COVERAGE_HARD_FLOOR
        and not corners_ok
    ):
        return False, 'Move closer.', scores
    if not corners_ok and warp_lock < _MIN_WARP_LOCK:
        return False, CAMERA_QUALITY_ERROR, scores
    if blur < _MIN_BLUR_VAR * 0.7:
        return False, CAMERA_QUALITY_ERROR, scores
    if diameter < _MIN_BUBBLE_DIAMETER_PX:
        return False, CAMERA_QUALITY_ERROR, scores
    if min(w, h) < int(_MIN_SHORT_SIDE * 0.85):
        return False, CAMERA_QUALITY_ERROR, scores
    if not aligned and warp_lock < _MIN_WARP_LOCK:
        return False, CAMERA_QUALITY_ERROR, scores

    # Accept when overall quality is good enough — e.g. 65–70% fill with
    # sharp corners + perspective is allowed (coverage alone must not reject).
    if combined < MIN_COMBINED_QUALITY:
        # Prefer actionable guidance when coverage is the weak leg AND corners
        # are missing. With corners locked, ask to hold steady / improve light.
        if (
            not corners_ok
            and fill_fraction is not None
            and fill_fraction < 0.60
            and parts['coverage'] < 55
            and parts['coverage'] <= min(parts['blur'], parts['corners'])
        ):
            return False, 'Move closer.', scores
        if blur_s < 50:
            return False, 'Hold steady.', scores
        if bright_s < 45:
            return False, 'Increase lighting.', scores
        return False, CAMERA_QUALITY_ERROR, scores

    return True, '', scores


def prepare_camera_sheet(
    image_path: str,
    template_path: str,
    output_path: Optional[str] = None,
    *,
    require_corners: bool = True,
) -> dict:
    """
    Camera capture → localized sheet → Adobe Scan enhance → quality gate.

    On success returns ok=True with `outputPath` pointing at a JPEG that is
    safe to pass into the existing upload `scan()` pipeline.
    On failure returns ok=False with CAMERA_QUALITY_ERROR — caller must NOT
    run OMR.
    """
    if not os.path.exists(image_path):
        return {'ok': False, 'error': 'Image not found', 'status': 'error'}

    template = load_template(template_path)
    img = read_image_any(image_path)
    if img is None:
        return {'ok': False, 'error': 'Could not read image', 'status': 'error'}

    dump = StageDumper(make_dump_dir(image_path, output_path))
    dump.save(1, img, name_override='01_raw')

    trace_dir = _make_trace_dir(image_path, output_path)
    _trace_stage(trace_dir, '01_raw', img)

    W, H = template_size(template)
    gray_raw = to_gray(img)
    edges = _edge_map(gray_raw)
    dump.save(2, edges, name_override='02_edges')

    ih, iw = img.shape[:2]
    paper_q = find_paper_quad(img)
    doc_q = None
    if paper_q is None:
        doc_q, _ = find_document_quad(img, target_aspect=W / float(H))
    fill_q = paper_q if paper_q is not None else doc_q
    fill_frac = quad_fill_fraction(order_quad_points(fill_q), iw, ih) if fill_q is not None else 0.0
    # Only reject tiny desk islands here — 60–80% fill is allowed when the
    # combined quality score (later) passes.
    if fill_frac > 0 and fill_frac < COVERAGE_HARD_FLOOR:
        # Only hard-block empty desk islands — a detected sheet with corners
        # continues into localization + combined quality below.
        return {
            'ok': False,
            'status': 'too-far',
            'error': 'Move closer.',
            'message': 'Move closer.',
            'fillFraction': round(fill_frac, 4),
            'qualityScores': {
                'fillFraction': round(fill_frac, 4),
                'coverageScore': round(coverage_score(fill_frac), 1),
                'blurScore': round(laplacian_variance(gray_raw), 1),
            },
        }

    # Prefer the same localization cascade as full scan (but we only use the
    # warp — we do not run bubble decode here).
    from .scanner import _localize_best_orientation

    best = _localize_best_orientation(img, template)
    loc = best[0] if best else None
    if not loc or not loc.get('ok') or loc.get('warped') is None:
        # Last-ditch: paper / document quad only (camera desk scenes).
        warped = None
        aligned = False
        corners_ok = False
        warp_lock = 0.0
        method = 'none'
        found = {}
        corner_diag = {}

        paper = find_paper_quad(img)
        quad = paper
        if quad is None:
            quad, _ = find_document_quad(img, target_aspect=W / float(H))
        if quad is not None:
            ordered = order_quad_points(quad)
            dst = np.array([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], dtype='float32')
            matrix = cv2.getPerspectiveTransform(ordered, dst)
            warped = cv2.warpPerspective(
                img, matrix, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE,
            )
            refined, found, corner_diag = verify_and_refine_corners(warped, template)
            if refined is not None:
                warped = refined
                corners_ok = True
                aligned = True
                method = 'camera-paper+corners' if paper is not None else 'camera-quad+corners'
            else:
                aligned = True
                method = 'camera-paper' if paper is not None else 'camera-quad'
            warp_lock = warp_lock_score(warped, template)

        if warped is None:
            dump.save(3, img, name_override='03_corners')
            return {
                'ok': False,
                'status': 'searching',
                'error': CAMERA_QUALITY_ERROR,
                'message': CAMERA_QUALITY_ERROR,
                'qualityScores': {'blurScore': round(laplacian_variance(gray_raw), 1)},
            }
    else:
        warped = loc['warped']
        aligned = bool(loc.get('aligned'))
        soft = bool(loc.get('softCornerFallback'))
        corners_ok = (not soft) and len(loc.get('foundCorners') or {}) >= 4
        if require_corners and soft:
            corners_ok = False
        warp_lock = float(loc.get('warpLock') or 0.0)
        method = loc.get('method') or 'localized'
        found = loc.get('foundCorners') or {}
        corner_diag = (loc.get('diagnostics') or {}).get('corners') or {}

    # 02: document boundary as detected, drawn on the RAW (un-warped) photo —
    # visual proof of what region the perspective transform actually used,
    # not a description of it.
    detected_overlay = img.copy()
    quad_metrics = quad_geometry_metrics(fill_q, iw, ih) if fill_q is not None else None
    if fill_q is not None:
        try:
            pts = order_quad_points(fill_q).astype(int)
            cv2.polylines(detected_overlay, [pts.reshape(-1, 1, 2)], True, (0, 255, 0), 6)
            for (x, y) in pts:
                cv2.circle(detected_overlay, (int(x), int(y)), 14, (0, 0, 255), -1)
        except Exception:
            pass
    _trace_stage(trace_dir, '02_document_overlay', detected_overlay)
    log_camera_metrics(
        '02_document_overlay',
        cornerCoordinates=(quad_metrics or {}).get('corners'),
        pageWidthRaw=iw,
        pageHeightRaw=ih,
        warpLock=round(warp_lock, 3),
        localizationConfidence=round(len(found) / 4.0, 3) if isinstance(found, dict) else 0.0,
        areaRatio=(quad_metrics or {}).get('areaRatio', round(fill_frac, 4)),
        perspectiveAngleDeg=(quad_metrics or {}).get('perspectiveAngleDeg'),
        templateRegistrationErrorPx=(
            round(e, 2) if (e := registration_error_px(corner_diag)) is not None else None
        ),
        method=method,
        aligned=bool(aligned),
        cornersOk=bool(corners_ok),
    )

    # Adobe-Scan-style page margin — never hand OMR (or the teacher preview)
    # a sheet cropped flush to the registration squares. Quality/enhancement
    # below all run on this padded canvas; warp_lock above was already
    # scored on the unpadded warp, so it stays a fair signal of corner lock.
    warped = add_document_border(warped)
    _trace_stage(trace_dir, '03_warped', warped)
    _wh, _ww = warped.shape[:2]
    log_camera_metrics(
        '03_warped',
        pageWidth=int(_ww),
        pageHeight=int(_wh),
        warpLock=round(warp_lock, 3),
        localizationConfidence=round(len(found) / 4.0, 3) if isinstance(found, dict) else 0.0,
        areaRatio=round(fill_frac, 4),
        templateRegistrationErrorPx=(
            round(e, 2) if (e := registration_error_px(corner_diag)) is not None else None
        ),
        method=method,
        aligned=bool(aligned),
        cornersOk=bool(corners_ok),
    )

    # Corner overlay dump
    def _draw_corners(canvas):
        for name, xy in (found or {}).items():
            try:
                if isinstance(xy, (tuple, list)) and len(xy) >= 2:
                    cv2.circle(canvas, (int(xy[0]), int(xy[1])), 12, (0, 255, 0), 3)
            except Exception:
                pass

    dump.save_overlay(3, warped, _draw_corners, name_override='03_corners')
    dump.save(4, warped, name_override='04_crop')
    dump.save(5, warped, name_override='05_perspective')

    # Reject soft raw-scene warps — never feed desk/laptop pixels to OMR.
    if (not aligned and warp_lock < _MIN_WARP_LOCK) or (
        require_corners and not corners_ok and warp_lock < 0.70
    ):
        return {
            'ok': False,
            'status': 'partial' if found else 'no-corners',
            'error': CAMERA_QUALITY_ERROR,
            'message': CAMERA_QUALITY_ERROR,
            'localizationMethod': method,
            'warpLock': round(warp_lock, 3),
        }

    ok_q, q_msg, scores = _validate_camera_sheet(
        warped,
        template=template,
        corners_ok=corners_ok,
        aligned=aligned,
        warp_lock=warp_lock,
        fill_fraction=fill_frac,
    )
    if not ok_q:
        try:
            print(f'[omr-camera] REJECT scores={json.dumps(scores)}', file=sys.stderr)
        except Exception:
            pass
        return {
            'ok': False,
            'status': 'quality-low',
            'error': q_msg or CAMERA_QUALITY_ERROR,
            'message': q_msg or CAMERA_QUALITY_ERROR,
            'qualityScores': scores,
            'localizationMethod': method,
        }

    stages = enhance_camera_document(warped)
    final = stages['finalBgr']
    _trace_stage(trace_dir, '04_enhanced', final)
    _fh, _fw = final.shape[:2]
    log_camera_metrics(
        '04_enhanced',
        pageWidth=int(_fw),
        pageHeight=int(_fh),
        warpLock=round(warp_lock, 3),
        areaRatio=round(fill_frac, 4),
        combinedQuality=scores.get('combinedQuality'),
        method=method,
    )
    dump.save(6, stages['shadowRemoved'], name_override='06_shadow_removed')
    dump.save(7, stages['binary'], name_override='07_threshold')
    dump.save(8, stages['cleaned'], name_override='08_cleaned')
    dump.save(9, stages['enhanced'], name_override='09_bubbles')
    dump.save(10, stages['inkGray'], name_override='10_rollnumber')
    dump.save(11, final, name_override='11_final')

    saved = False
    if output_path:
        try:
            parent = os.path.dirname(output_path)
            if parent:
                os.makedirs(parent, exist_ok=True)
            saved = bool(cv2.imwrite(output_path, final, [cv2.IMWRITE_JPEG_QUALITY, 95]))
            saved = saved and os.path.exists(output_path)
        except Exception as exc:
            print(f'[omr-camera] write failed: {exc}', file=sys.stderr)
            saved = False

    if saved:
        # Hash the EXACT bytes on disk at output_path (not a re-encode of
        # `final` in memory) — this is the file scan() will actually open.
        # Also copy those exact bytes into the trace dir under the name
        # scan()'s own '[omr-trace] scan() input ... sha256=' log line can be
        # diffed against, so identity end-to-end is provable, not asserted.
        try:
            with open(output_path, 'rb') as f:
                sent_bytes = f.read()
            sent_hash = hashlib.sha256(sent_bytes).hexdigest()
            sent_trace_path = os.path.join(trace_dir, '05_image_sent_to_omr.jpg')
            with open(sent_trace_path, 'wb') as f:
                f.write(sent_bytes)
            h_final, w_final = final.shape[:2]
            print(
                f'[omr-trace] 05_image_sent_to_omr file={sent_trace_path} '
                f'outputPath={output_path} dims={w_final}x{h_final} '
                f'sha256={sent_hash} bytes={len(sent_bytes)}',
                file=sys.stderr,
            )
        except Exception as exc:
            print(f'[omr-trace] 05_image_sent_to_omr FAILED: {exc}', file=sys.stderr)

    try:
        print(
            f'[omr-camera] OK method={method} lock={warp_lock:.2f} '
            f'blur={scores["blurScore"]} bright={scores["brightnessScore"]} '
            f'contrast={scores["contrastScore"]} saved={saved}',
            file=sys.stderr,
        )
    except Exception:
        pass

    return {
        'ok': True,
        'status': 'ready',
        'message': 'OMR Sheet Detected',
        'outputPath': output_path if saved else None,
        'croppedImageSaved': saved,
        'localizationMethod': method,
        'warpLock': round(warp_lock, 3),
        'qualityScores': scores,
        'sheetDetected': True,
        'cornersFound': list(found.keys()) if isinstance(found, dict) else [],
    }


def prepare_camera_sheet_cli(image_path: str, template_path: str, output_path: str) -> dict:
    """CLI helper for Node `source=camera` preprocess-before-scan."""
    return prepare_camera_sheet(image_path, template_path, output_path, require_corners=True)
