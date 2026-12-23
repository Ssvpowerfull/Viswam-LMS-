import cv2
import numpy as np
import pytest

from omr.grid_align import refine_answer_column
from omr.boundary_marks import reconcile_boundary_marks


def printed_column(missing=None):
    gray = np.full((1540, 400), 225, np.uint8)
    expected, predicted = [], []
    for row in range(25):
        y = 90 + 55 * row
        predicted.append([(100 + 55 * i, y) for i in range(4)])
        actual = [(x - row, y + row + i) for i, (x, _) in enumerate(predicted[-1])]
        expected.append(actual)
        if row != missing:
            for i, center in enumerate(actual):
                cv2.circle(gray, center, 14, 45, -1 if i == row % 4 else 2)
    return gray, predicted, expected


def test_drift_correction_follows_paper_even_with_rotating_answers():
    gray, predicted, expected = printed_column()
    fitted = refine_answer_column(gray, predicted)
    assert fitted is not None
    np.testing.assert_allclose(fitted, expected, atol=2)
    assert refine_answer_column(gray, expected) is None


def test_drift_below_tolerance_is_left_uncorrected():
    gray, predicted, expected = printed_column()
    pitch = 55
    nudged = [[(x + int(0.19 * pitch), y) for x, y in row] for row in expected]
    # Printed rings stay on the true centers; a sub-tolerance prediction must not be rewritten.
    assert refine_answer_column(gray, expected) is None
    fitted = refine_answer_column(gray, nudged)
    assert fitted is None or np.max(np.abs(np.asarray(fitted) - np.asarray(expected))) <= 0.20 * pitch + 2

def test_missing_row_does_not_shift_subsequent_answers():
    gray, predicted, _ = printed_column(missing=12)
    assert refine_answer_column(gray, predicted) is None


@pytest.mark.parametrize('reason', ['hollow-core-not-filled', 'tick-or-slash-mark'])
def test_boundary_evidence_cannot_silently_overrule_shape(reason):
    gray = np.full((120, 120), 230, np.uint8)
    cv2.circle(gray, (60, 60), 14, 30, -1)
    bubble = {'shapeReasons': [reason], 'shape': {'coreCoverage': .3}}
    decision = {'bubbles': {'A': bubble}, 'status': 'blank', 'marked': []}
    result = reconcile_boundary_marks(gray, [('A', 60, 60)], 14, decision)
    assert result['status'] == 'uncertain'
    assert not result['marked']


def test_faint_extra_stroke_among_solid_fills_requires_review():
    gray = np.full((100, 250), 225, np.uint8)
    centers = [('A', 45, 50), ('B', 100, 50), ('C', 155, 50)]
    for _, x, y in centers[:2]:
        cv2.circle(gray, (x, y), 14, 30, -1)
    cv2.circle(gray, (145, 40), 5, 30, -1)
    bubbles = {label: {'shape': {'areaRatio': area}}
               for label, area in zip('ABC', [1.4, 1.4, .38])}
    result = reconcile_boundary_marks(gray, centers, 14, {
        'status': 'multi', 'marked': list('ABC'), 'bubbles': bubbles})
    assert result['status'] == 'uncertain'
    assert result['candidate'] == 'C'
    assert not result['marked']


def test_dark_partial_dot_is_not_a_confident_blank():
    bubble = {'shape': {'coreCoverage': 1., 'areaRatio': .3},
              'shapeReasons': ['dot-or-speck-mark'], 'fillRatio': .8}
    gray = np.full((100, 100), 225, np.uint8)
    cv2.circle(gray, (50, 50), 7, 30, -1)
    result = reconcile_boundary_marks(gray, [('A', 50, 50)], 14, {
        'status': 'blank', 'marked': [], 'bubbles': {'A': bubble}})
    assert result['status'] == 'uncertain'
    assert result['candidate'] == 'A'
