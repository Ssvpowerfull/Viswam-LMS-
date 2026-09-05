"""bubble_area_coverage must separate a real fill from a centre dot / speck.

Background: the intensity pass samples only the inner 55% of the bubble
radius, so a dot covering ~half the bubble's diameter read as a ~50% fill and
was accepted as an answer. Coverage over the whole interior is what the final
answer gate in scanner.py now enforces (MIN_ANSWER_AREA_COVERAGE).
"""

import cv2
import numpy as np

from omr.bubble_detector import bubble_area_coverage, _metrics_at
from omr.constants import MIN_ANSWER_AREA_COVERAGE, MIN_ANSWER_AREA_COVERAGE_LOW_RES

R = 14.0


def _bubble(mark_radius: float | None, ink: int = 40) -> tuple[np.ndarray, int, int]:
    img = np.full((120, 120), 235, np.uint8)
    cx, cy = 60, 60
    cv2.circle(img, (cx, cy), int(R), 120, 1)  # printed ring
    if mark_radius:
        cv2.circle(img, (cx, cy), int(round(mark_radius)), ink, -1)
    return cv2.GaussianBlur(img, (3, 3), 0), cx, cy


def test_empty_bubble_has_no_coverage():
    img, cx, cy = _bubble(None)
    assert bubble_area_coverage(img, cx, cy, R) < 0.05


def test_full_fill_passes_gate():
    for frac in (0.75, 0.9, 1.0):
        img, cx, cy = _bubble(R * frac)
        cov = bubble_area_coverage(img, cx, cy, R)
        assert cov >= 0.7, (frac, cov)
        assert cov >= MIN_ANSWER_AREA_COVERAGE


def test_centre_dot_fails_gate_even_when_inner_fill_ratio_passes():
    # A dot 30% of the radius wide fills most of the inner sampling disk...
    img, cx, cy = _bubble(R * 0.3)
    inner_fill, _dark, _lc = _metrics_at(img, cx, cy, R)
    assert inner_fill >= 0.28, inner_fill  # would clear MIN_ANSWER_FILL
    # ...but covers only a sliver of the real bubble.
    cov = bubble_area_coverage(img, cx, cy, R)
    assert cov < MIN_ANSWER_AREA_COVERAGE_LOW_RES, cov


def test_speck_is_far_below_gate():
    img, cx, cy = _bubble(R * 0.15)
    assert bubble_area_coverage(img, cx, cy, R) < 0.15


def test_gate_ordering():
    assert 0 < MIN_ANSWER_AREA_COVERAGE_LOW_RES <= MIN_ANSWER_AREA_COVERAGE < 0.6
