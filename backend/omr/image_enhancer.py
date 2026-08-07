"""
ImageEnhancer — cleans a perspective-corrected page for reliable bubble
reading: shadow removal, adaptive threshold, brightness normalization,
contrast enhancement, sharpening, white background. Only ever runs on the
output of PerspectiveCorrection, never on the raw camera frame.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np


@dataclass
class Enhanced:
    bgr: np.ndarray
    """Grayscale plane after shadow removal / normalization / contrast /
    sharpen / whiten — what gets displayed and what bubble sampling reads."""
    gray: np.ndarray
    """Adaptive-threshold binary ink mask (255 = ink) — a second, purely
    local signal BubbleDetector blends with the grayscale darkness metric so
    a filled bubble under uneven lighting still reads as filled."""
    binary: np.ndarray


def _remove_shadows(gray: np.ndarray, *, kernel_size: int = 35) -> np.ndarray:
    """Divides out large-scale illumination variation (shadows, uneven desk
    lighting) while preserving fine ink detail — a large median-blurred
    'background' estimate divided back out of the original."""
    k = kernel_size | 1
    background = cv2.medianBlur(gray, k)
    background = np.where(background == 0, 1, background).astype(np.float32)
    normalized = (gray.astype(np.float32) / background) * 255.0
    return np.clip(normalized, 0, 255).astype(np.uint8)


def _normalize_brightness(gray: np.ndarray, *, target_white: float = 235.0) -> np.ndarray:
    """Scales so the page's paper-white tone lands near target_white,
    without blowing out already-bright pixels or crushing dark ink."""
    paper = float(np.percentile(gray, 92))
    if paper < 100:
        return gray  # unusually dark overall — don't amplify noise
    scale = float(np.clip(target_white / paper, 1.0, 1.3))
    scaled = gray.astype(np.float32) * scale
    out = np.where(gray < 100, gray.astype(np.float32), scaled)  # leave dark ink alone
    return np.clip(out, 0, 255).astype(np.uint8)


def _enhance_contrast(gray: np.ndarray) -> np.ndarray:
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    return clahe.apply(gray)


def _sharpen(gray: np.ndarray, *, amount: float = 0.6) -> np.ndarray:
    """Unsharp mask — crisper bubble rings and roll/answer ink without
    amplifying paper-grain noise the way a naive kernel filter would."""
    blurred = cv2.GaussianBlur(gray, (0, 0), sigmaX=2.0)
    sharpened = cv2.addWeighted(gray, 1 + amount, blurred, -amount, 0)
    return np.clip(sharpened, 0, 255).astype(np.uint8)


def _whiten_background(gray: np.ndarray, *, threshold: float = 225.0) -> np.ndarray:
    """Pushes near-white background pixels to pure white — the flatbed-scan
    look, and it also removes faint paper texture that would otherwise read
    as noise to the bubble sampler."""
    out = gray.copy()
    out[out >= threshold] = 255
    return out


def _adaptive_threshold(gray: np.ndarray) -> np.ndarray:
    blurred = cv2.GaussianBlur(gray, (3, 3), 0)
    return cv2.adaptiveThreshold(
        blurred, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 41, 9,
    )


def enhance(bgr: np.ndarray) -> Enhanced:
    if bgr.ndim == 3:
        ycrcb = cv2.cvtColor(bgr, cv2.COLOR_BGR2YCrCb)
        y, cr, cb = cv2.split(ycrcb)
    else:
        y, cr, cb = bgr, None, None

    y = _remove_shadows(y)
    y = _normalize_brightness(y)
    y = _enhance_contrast(y)
    binary = _adaptive_threshold(y)
    y = _sharpen(y)
    y = _whiten_background(y)

    if cr is not None and cb is not None:
        # Keep colour but desaturate slightly — a flatbed-scan look, and
        # keeps blue/black pen dark on the plane bubble sampling reads.
        cr_n = cv2.addWeighted(cr, 0.85, np.full_like(cr, 128), 0.15, 0)
        cb_n = cv2.addWeighted(cb, 0.85, np.full_like(cb, 128), 0.15, 0)
        final_bgr = cv2.cvtColor(cv2.merge([y, cr_n, cb_n]), cv2.COLOR_YCrCb2BGR)
    else:
        final_bgr = cv2.cvtColor(y, cv2.COLOR_GRAY2BGR)

    return Enhanced(bgr=final_bgr, gray=y, binary=binary)
