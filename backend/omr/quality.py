"""Quality engine — per-check scores + overall qualityScore."""

from __future__ import annotations

import cv2
import numpy as np

from .constants import (
    FOLDED_SHEET_ERROR,
    MOTION_BLUR_ERROR,
    QUICK_BRIGHT_MEAN,
    QUICK_DARK_MEAN,
    QUICK_GLARE_FRACTION,
    QUICK_MIN_BLUR_VAR,
)
from .preprocess import detect_glare_mask, to_gray


def laplacian_variance(gray: np.ndarray) -> float:
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def analyze_lighting(gray: np.ndarray):
    mean_brightness = float(np.mean(gray))
    overexposed_fraction = float(np.mean(gray >= 250))
    underexposed_fraction = float(np.mean(gray <= 40))
    if mean_brightness < QUICK_DARK_MEAN:
        return 'dark', mean_brightness, overexposed_fraction, underexposed_fraction
    if overexposed_fraction > QUICK_GLARE_FRACTION:
        return 'glare', mean_brightness, overexposed_fraction, underexposed_fraction
    if mean_brightness > QUICK_BRIGHT_MEAN and overexposed_fraction > 0.5:
        return 'glare', mean_brightness, overexposed_fraction, underexposed_fraction
    return 'ok', mean_brightness, overexposed_fraction, underexposed_fraction


def detect_motion_blur(gray: np.ndarray) -> bool:
    var = laplacian_variance(gray)
    if var >= QUICK_MIN_BLUR_VAR:
        return False
    gx = cv2.Sobel(gray, cv2.CV_64F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_64F, 0, 1, ksize=3)
    ax, ay = float(np.mean(np.abs(gx))), float(np.mean(np.abs(gy)))
    if max(ax, ay) < 1e-3:
        return True
    ratio = max(ax, ay) / (min(ax, ay) + 1e-6)
    return ratio > 2.4 and var < QUICK_MIN_BLUR_VAR * 1.5


def detect_fold_creases(gray: np.ndarray) -> bool:
    edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 40, 120)
    lines = cv2.HoughLinesP(
        edges,
        1,
        np.pi / 180,
        threshold=120,
        minLineLength=gray.shape[1] // 3,
        maxLineGap=20,
    )
    if lines is None or len(lines) == 0:
        return False
    long_lines = 0
    for line in lines[:40]:
        pts = line.reshape(-1)
        if pts.size < 4:
            continue
        x1, y1, x2, y2 = [int(v) for v in pts[:4]]
        length = float(np.hypot(x2 - x1, y2 - y1))
        if length > gray.shape[1] * 0.45:
            long_lines += 1
    return long_lines >= 3


def _score_blur(var: float) -> float:
    # Map Laplacian variance → 0..100 (typical clean sheet ~80–400+)
    if var >= 120:
        return 100.0
    if var >= QUICK_MIN_BLUR_VAR:
        return float(np.clip(55 + (var - QUICK_MIN_BLUR_VAR) * 0.6, 55, 99))
    return float(np.clip(var / QUICK_MIN_BLUR_VAR * 50, 0, 50))


def _score_lighting(brightness: float, under_frac: float) -> float:
    # Ideal paper mean ~180–230
    if brightness < QUICK_DARK_MEAN:
        return float(np.clip(brightness / QUICK_DARK_MEAN * 40, 0, 40))
    if brightness > 245:
        return float(np.clip(100 - (brightness - 245) * 4, 40, 85))
    ideal = 210.0
    dist = abs(brightness - ideal)
    score = 100.0 - dist * 0.35 - under_frac * 80
    return float(np.clip(score, 0, 100))


def _score_glare(glare_frac: float) -> float:
    if glare_frac <= 0.02:
        return 100.0
    if glare_frac >= QUICK_GLARE_FRACTION:
        return float(np.clip(30 - glare_frac * 20, 0, 40))
    return float(np.clip(100 - glare_frac * 200, 40, 100))


def _score_shadow(gray: np.ndarray) -> float:
    """Low spatial std after large blur = even lighting; high = heavy shadows."""
    bg = cv2.GaussianBlur(gray, (0, 0), 25)
    std = float(np.std(bg))
    # Even sheet ~5–20; harsh shadow >> 35
    if std <= 12:
        return 100.0
    if std >= 45:
        return float(np.clip(100 - std, 20, 55))
    return float(np.clip(100 - (std - 12) * 2.2, 55, 100))


def _score_crop(corners_ok: bool, aligned: bool) -> float:
    if corners_ok and aligned:
        return 100.0
    if corners_ok:
        return 88.0
    return 35.0


def _score_rotation(aligned: bool, corners_ok: bool) -> float:
    if aligned and corners_ok:
        return 99.0
    if corners_ok:
        return 85.0
    return 40.0


def evaluate_quality(
    image,
    *,
    corners_ok: bool = True,
    aligned: bool = True,
) -> dict:
    """
    Returns:
      qualityScore, checks{blur,lighting,glare,crop,rotation,shadow}, warnings, rejectReason
    """
    gray = to_gray(image) if not isinstance(image, np.ndarray) or image.ndim == 3 else image
    blur_var = laplacian_variance(gray)
    lighting, brightness, over_frac, under_frac = analyze_lighting(gray)
    _, glare_frac = detect_glare_mask(gray)
    glare_frac = max(glare_frac, over_frac)

    checks = {
        'blur': round(_score_blur(blur_var), 1),
        'lighting': round(_score_lighting(brightness, under_frac), 1),
        'glare': round(_score_glare(glare_frac), 1),
        'crop': round(_score_crop(corners_ok, aligned), 1),
        'rotation': round(_score_rotation(aligned, corners_ok), 1),
        'shadow': round(_score_shadow(gray), 1),
    }

    # Weighted overall
    weights = {
        'blur': 0.25,
        'lighting': 0.2,
        'glare': 0.15,
        'crop': 0.2,
        'rotation': 0.1,
        'shadow': 0.1,
    }
    quality = sum(checks[k] * weights[k] for k in weights)
    quality = float(np.clip(quality, 0, 100))

    warnings: list[str] = []
    reject = None

    if checks['blur'] < 50:
        warnings.append('blurry')
        if detect_motion_blur(gray):
            warnings.append('motion-blur')
            reject = MOTION_BLUR_ERROR
        else:
            reject = reject or 'Image is blurry. Please hold the sheet steady.'
    if lighting == 'dark' or checks['lighting'] < 45:
        warnings.append('too-dark')
        reject = reject or 'Increase lighting.'
    if checks['glare'] < 55:
        warnings.append('glare')
        reject = reject or 'Reduce glare.'
    if checks['shadow'] < 55:
        warnings.append('uneven-shadow')
    if not corners_ok:
        warnings.append('corners-missing')
        reject = reject or 'Move the full sheet inside the frame.'
    if not aligned:
        warnings.append('weak-alignment')
    if detect_fold_creases(gray):
        warnings.append('possible-fold')
        if not corners_ok:
            reject = reject or FOLDED_SHEET_ERROR
    if brightness > QUICK_BRIGHT_MEAN:
        warnings.append('too-bright')

    return {
        'qualityScore': round(quality, 1),
        'checks': checks,
        'warnings': warnings,
        'rejectReason': reject,
        'blurVariance': round(blur_var, 1),
        'brightness': round(brightness, 1),
        'glareFraction': round(glare_frac, 4),
    }


def quality_score(gray: np.ndarray, corners_ok: bool, aligned: bool) -> tuple[float, list[str], str | None]:
    """Backward-compatible tuple API used by scanner.py."""
    report = evaluate_quality(gray, corners_ok=corners_ok, aligned=aligned)
    return report['qualityScore'], report['warnings'], report['rejectReason']


def stage(stage_id: str, label: str, passed: bool, detail: str = '') -> dict:
    return {
        'id': stage_id,
        'label': label,
        'pass': bool(passed),
        'detail': detail or '',
    }
