"""Children's odd marks go to teacher review instead of being dropped or turned into answers."""
import cv2
import numpy as np

from omr.boundary_marks import changed_answer_candidate, reconcile_boundary_marks

RADIUS = 14
CENTERS = [('A', 40, 40), ('B', 90, 40), ('C', 140, 40), ('D', 190, 40)]


def _sheet(filled_label):
    gray = np.full((80, 230), 235, np.uint8)
    for label, cx, cy in CENTERS:
        cv2.circle(gray, (cx, cy), RADIUS, 120, 1)
        if label == filled_label:
            cv2.circle(gray, (cx, cy), RADIUS - 1, 30, -1)
    return gray


def _decision(status, marked, final_states):
    return {'status': status, 'marked': list(marked), 'answer': marked[0] if len(marked) == 1 else None,
            'confidence': 0.25, 'bubbles': {k: {'finalState': v} for k, v in final_states.items()}}


def test_shape_rejected_mark_is_not_put_back_as_an_answer():
    decision = _decision('uncertain', [], {'A': 'empty', 'B': 'empty', 'C': 'invalid', 'D': 'empty'})
    out = reconcile_boundary_marks(_sheet('C'), CENTERS, RADIUS, decision)
    assert out['status'] == 'uncertain' and out['marked'] == [] and out['candidate'] == 'C'


def test_accepted_fill_is_still_confirmed():
    decision = _decision('answered', ['C'], {'A': 'empty', 'B': 'empty', 'C': 'filled', 'D': 'empty'})
    out = reconcile_boundary_marks(_sheet('C'), CENTERS, RADIUS, decision)
    assert out['status'] == 'answered' and out['marked'] == ['C']


def test_circled_then_filled_is_a_changed_answer():
    decision = {'status': 'multi', 'marked': ['B', 'D'], 'bubbles': {
        'B': {'shape': {'coreCoverage': 0.33}}, 'D': {'shape': {'coreCoverage': 1.0}}}}
    assert changed_answer_candidate(decision) == 'D'


def test_two_solid_fills_stay_a_double_mark():
    decision = {'status': 'multi', 'marked': ['B', 'C'], 'bubbles': {
        'B': {'shape': {'coreCoverage': 0.95}}, 'C': {'shape': {'coreCoverage': 0.9}}}}
    assert changed_answer_candidate(decision) is None


def _shape(circ, sol, comp):
    return {'contourFound': True, 'circularity': circ, 'solidity': sol, 'completeness': comp,
            'radiusOk': True, 'positionOk': True, 'nComponents': 1, 'largestComponentFrac': 1.0,
            'inkCoverage': 0.96, 'coreCoverage': 0.88, 'radiusRatio': 0.93}


def test_heavy_tick_through_the_centre_is_not_a_fill():
    from omr.bubble_shape import classify_with_shape
    state, reasons = classify_with_shape('filled', _shape(0.331, 0.671, 0.662))  # real sheet 06 Q13
    assert state == 'invalid' and 'tick-or-slash-mark' in reasons


def test_rough_scribbled_fill_is_still_a_fill():
    from omr.bubble_shape import classify_with_shape
    assert classify_with_shape('filled', _shape(0.489, 0.835, 0.896))[0] == 'filled'  # real sheet 05 Q23
