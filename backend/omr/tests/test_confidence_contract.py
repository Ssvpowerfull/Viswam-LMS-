from omr.confidence import to_enterprise_answer
from omr.scanner import edge_padding_fractions

import numpy as np


def test_enterprise_answer_uses_post_shape_marked_verdict():
    row = to_enterprise_answer(55, {
        'status': 'answered',
        'answer': None,
        'marked': ['C'],
        'confidence': 0.92,
    })
    assert row['answer'] == 'C'
    assert row['marked'] == ['C']


def test_enterprise_answer_does_not_leak_stale_answer():
    row = to_enterprise_answer(56, {
        'status': 'blank',
        'answer': 'D',
        'marked': [],
        'confidence': 0.2,
    })
    assert row['answer'] is None
    assert row['marked'] == []


def test_edge_padding_detects_cropped_warp_without_corner_false_positive():
    page = np.full((1000, 700), 220, dtype=np.uint8)
    page[:30, :] = 0
    padding = edge_padding_fractions(page)
    assert padding['top'] == 1.0
    assert padding['right'] == 0.0

    complete = np.full((1000, 700), 220, dtype=np.uint8)
    complete[:40, :40] = 0
    complete[:40, -40:] = 0
    padding = edge_padding_fractions(complete)
    assert max(padding.values()) < 0.90
