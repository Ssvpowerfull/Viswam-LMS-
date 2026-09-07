import numpy as np
import pytest
from omr.bubble_detector import _metrics_at, metrics_batch


@pytest.mark.parametrize('radius', [3.0, 8.3, 12.0, 17.4, 22.0])
@pytest.mark.parametrize('kind', ['noise', 'paper', 'light-mark', 'dark-mark'])
def test_batched_header_sampling_matches_scalar_exactly(radius, kind):
    rng = np.random.default_rng(123)
    gray = rng.integers(0, 256, (160, 200), dtype=np.uint8)
    if kind != 'noise':
        gray[:] = 220
        gray[65:90, 75:100] = {'paper': 220, 'light-mark': 190, 'dark-mark': 30}[kind]
    centers = [(x, y) for y in range(50, 103, 3) for x in range(60, 113, 3)]
    centers += [(0, 0), (-5, 70), (199, 159), (20, 1), (1000, 1000)]
    expected = [_metrics_at(gray, x, y, radius) for x, y in centers]
    np.testing.assert_array_equal(metrics_batch(gray, centers, radius), expected)


def test_empty_header_batch():
    assert metrics_batch(np.zeros((10, 10), np.uint8), [], 4) == []
