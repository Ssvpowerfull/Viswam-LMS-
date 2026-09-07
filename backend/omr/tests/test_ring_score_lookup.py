from unittest.mock import patch
import cv2
import numpy as np
import pytest
from omr import grid_offset as grid


@pytest.mark.parametrize('offset', [(-8, 6), (0, 0), (12, -4)])
def test_ring_map_preserves_translation_and_evidence(offset):
    gray = np.full((480, 480), 225, np.uint8)
    points = [(x, y) for y in range(55, 430, 55) for x in range(55, 430, 55)]
    for i, (x, y) in enumerate(points):
        cv2.circle(gray, (x + offset[0], y + offset[1]), 12, 40, -1 if i % 7 == 0 else 2, cv2.LINE_AA)
    kernel = grid._make_ring_kernel(12)
    lookup = grid._ring_score_lookup(gray, kernel, points, 24)
    for dx, dy in [(0, 0), offset, (-22, -22), (22, 22)]:
        assert lookup(dx, dy) == pytest.approx(grid._mean_ring_score(gray, kernel, points, dx, dy), abs=2e-5)
    actual = grid._best_ring_translation(gray, points, 12, search=16)
    with patch.object(grid, '_ring_score_lookup', side_effect=lambda image, ring, pts, padding:
                      lambda tx, ty: grid._mean_ring_score(image, ring, pts, tx, ty)):
        expected = grid._best_ring_translation(gray, points, 12, search=16)
    assert actual[:2] == expected[:2]
    assert actual[2] == pytest.approx(expected[2], abs=2e-5)
