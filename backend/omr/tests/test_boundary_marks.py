import cv2
import numpy as np
from omr.boundary_marks import boundary_mark_evidence, reconcile_boundary_marks


def test_solid_edge_marks_are_consistent_across_rows_options_and_light():
    for paper in (145, 235):
        for row in range(20):
            for option in range(4):
                gray = np.full((1100, 280), paper, np.uint8)
                centers = [(label, 50 + i * 55, 45 + row * 50) for i, label in enumerate('ABCD')]
                for _, x, y in centers:
                    cv2.circle(gray, (x, y), 14, paper - 40, 1)
                label, cx, cy = centers[option]
                cv2.circle(gray, (cx + 6, cy - 3), 12, paper - 100, -1)
                decision = {'status': 'blank', 'marked': [], 'answer': None, 'confidence': .9, 'bubbles': {}}
                result = reconcile_boundary_marks(gray, centers, 14, decision)
                assert result['status'] == 'answered', (row, option, result)
                assert result['marked'] == [label], (row, option, result)


def test_printed_rings_dots_ticks_and_detached_marks_are_not_answers():
    for kind in ('ring', 'dot', 'tick', 'detached'):
        gray = np.full((120, 120), 235, np.uint8)
        cv2.circle(gray, (60, 60), 14, 100, 1)
        if kind == 'dot': cv2.circle(gray, (60, 60), 3, 20, -1)
        if kind == 'tick': cv2.line(gray, (52, 60), (59, 66), 20, 2); cv2.line(gray, (59, 66), (70, 50), 20, 2)
        if kind == 'detached': cv2.circle(gray, (86, 60), 8, 20, -1)
        assert boundary_mark_evidence(gray, 60, 60, 14) == 'none', kind


def test_hollow_outside_circle_requires_review_and_never_guesses():
    for dx, dy in ((0, 0), (2, 0), (0, -2)):
        gray = np.full((120, 300), 235, np.uint8)
        centers = [(label, 50 + i * 60, 60) for i, label in enumerate('ABCD')]
        for _, x, y in centers: cv2.circle(gray, (x, y), 14, 100, 1)
        cv2.circle(gray, (50 + dx, 60 + dy), 20, 20, 2)
        result = reconcile_boundary_marks(gray, centers, 14, {'status': 'blank', 'marked': [], 'bubbles': {}, 'confidence': .9})
        assert result['status'] == 'uncertain'
        assert result['marked'] == []


def test_two_boundary_fills_stay_multi():
    gray = np.full((120, 300), 235, np.uint8)
    centers = [(label, 50 + i * 60, 60) for i, label in enumerate('ABCD')]
    for _, x, y in centers[:2]: cv2.circle(gray, (x+5, y), 12, 20, -1)
    result = reconcile_boundary_marks(gray, centers, 14, {'status': 'blank', 'marked': [], 'bubbles': {}, 'confidence': .9})
    assert result['status'] == 'multi'
    assert result['marked'] == ['A', 'B']
