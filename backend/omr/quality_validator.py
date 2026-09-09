"""
QualityValidator — blur / brightness / glare / contrast / corner checks,
producing one status from the shared vocabulary in constants.py for both
the live detection loop (fast, cheap) and the full post-capture gate.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import cv2
import numpy as np

from .constants import (
    FULL_MAX_BRIGHTNESS,
    FULL_MAX_GLARE_FRACTION,
    FULL_MIN_BLUR_VARIANCE,
    FULL_MIN_BRIGHTNESS,
    FULL_MIN_CONTRAST,
    LIVE_MAX_BRIGHTNESS,
    LIVE_MAX_GLARE_FRACTION,
    LIVE_MIN_BLUR_VARIANCE,
    LIVE_MIN_BRIGHTNESS,
    LIVE_MIN_FILL_FRACTION,
    STATUS_BLURRY,
    STATUS_DARK,
    STATUS_GLARE,
    STATUS_LOW_QUALITY,
    STATUS_NO_DOCUMENT,
    STATUS_PARTIAL_CORNERS,
    STATUS_READY,
    STATUS_TOO_FAR,
    VALIDATION_MESSAGES,
)


def blur_variance(gray: np.ndarray) -> float:
    return float(cv2.Laplacian(gray, cv2.CV_64F).var())


def _brightness_and_glare(gray: np.ndarray) -> tuple[float, float]:
    return float(np.mean(gray)), float(np.mean(gray >= 250))


def dark_region_fraction(gray: np.ndarray) -> float:
    """Flag a substantial dark obstruction/shadow, not individual marks.

    The page must already be perspective-normalized. Exclude its title and
    border so registration squares cannot trigger the content-region gate.
    """
    h, w = gray.shape[:2]
    content = gray[int(h*.12):int(h*.88), int(w*.05):int(w*.95)]
    if not content.size:
        return 1.0
    return max(float(np.mean(tile < 50)) for row in np.array_split(content, 8, axis=0)
               for tile in np.array_split(row, 8, axis=1) if tile.size)


@dataclass
class ValidationResult:
    status: str
    message: str
    ok: bool
    scores: dict = field(default_factory=dict)


class QualityValidator:
    def validate_live(self, bgr: np.ndarray, *, corners_found: int, fill_fraction: float) -> ValidationResult:
        """Fast checks for the live loop — order matters: cheap
        detection-shape checks before any per-pixel scoring."""
        if corners_found == 0:
            return self._result(STATUS_NO_DOCUMENT, {})
        if corners_found < 4:
            return self._result(STATUS_PARTIAL_CORNERS, {'cornersFound': corners_found})
        if fill_fraction < LIVE_MIN_FILL_FRACTION:
            return self._result(STATUS_TOO_FAR, {'fillFraction': round(fill_fraction, 3)})

        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY) if bgr.ndim == 3 else bgr
        blur = blur_variance(gray)
        brightness, glare = _brightness_and_glare(gray)
        scores = {
            'blurVariance': round(blur, 1),
            'brightness': round(brightness, 1),
            'glareFraction': round(glare, 3),
            'fillFraction': round(fill_fraction, 3),
        }

        if blur < LIVE_MIN_BLUR_VARIANCE:
            # Live framing stills are tiny/compressed — never block auto-capture
            # on soft focus. Full process() still runs the real quality gate.
            scores['softLiveFrame'] = True
        if brightness < LIVE_MIN_BRIGHTNESS:
            return self._result(STATUS_DARK, scores)
        if glare > LIVE_MAX_GLARE_FRACTION or brightness > LIVE_MAX_BRIGHTNESS:
            return self._result(STATUS_GLARE, scores)
        scores['darkRegionFraction'] = round(dark_region_fraction(gray), 3)
        if scores['darkRegionFraction'] > 0.75:
            return ValidationResult(STATUS_LOW_QUALITY, 'Remove the obstruction or strong shadow across the bubbles.', False, scores)
        return self._result(STATUS_READY, scores)

    def validate_full(
        self, warped_bgr: np.ndarray, *, alignment_confidence: float, all_corners_found: bool,
    ) -> ValidationResult:
        """Full post-capture gate, run on the perspective-corrected (and
        template-aligned) page before enhancement — decides whether OMR
        reading should even be attempted on this capture."""
        gray = cv2.cvtColor(warped_bgr, cv2.COLOR_BGR2GRAY) if warped_bgr.ndim == 3 else warped_bgr
        blur = blur_variance(gray)
        brightness, glare = _brightness_and_glare(gray)
        contrast = float(np.std(gray))
        scores = {
            'blurVariance': round(blur, 1),
            'brightness': round(brightness, 1),
            'glareFraction': round(glare, 3),
            'contrast': round(contrast, 1),
            'alignmentConfidence': round(alignment_confidence, 3),
        }

        if not all_corners_found:
            return self._result(STATUS_PARTIAL_CORNERS, scores)
        if blur < FULL_MIN_BLUR_VARIANCE:
            return self._result(STATUS_BLURRY, scores)
        if brightness < FULL_MIN_BRIGHTNESS:
            return self._result(STATUS_DARK, scores)
        if glare > FULL_MAX_GLARE_FRACTION or brightness > FULL_MAX_BRIGHTNESS:
            return self._result(STATUS_GLARE, scores)
        if contrast < FULL_MIN_CONTRAST:
            return self._result(STATUS_LOW_QUALITY, scores)
        scores['darkRegionFraction'] = round(dark_region_fraction(gray), 3)
        if scores['darkRegionFraction'] > 0.65:
            return ValidationResult(STATUS_LOW_QUALITY, 'A dark obstruction or strong shadow covers part of the sheet. Retake it.', False, scores)
        return self._result(STATUS_READY, scores)

    def _result(self, status: str, scores: dict) -> ValidationResult:
        return ValidationResult(
            status=status,
            message=VALIDATION_MESSAGES.get(status, 'Scan quality is too low. Please scan again.'),
            ok=status == STATUS_READY,
            scores=scores,
        )
