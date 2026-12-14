from omr.timings import stage_timings


def test_stage_timings_splits_total_by_progress_marks():
    marks = [(15, 1.1), (20, 1.3), (40, 4.1), (60, 6.4), (80, 7.0), (88, 7.2)]
    out = stage_timings(1.0, marks, 7.5, cold=True)
    assert out['cold'] is True
    assert out['totalMs'] == 6500
    assert out['stagesMs'] == {
        'startup': 100, 'load': 200, 'normalize': 2800, 'align': 2300,
        'measure': 600, 'interpret': 200, 'finish': 300,
    }
    assert sum(out['stagesMs'].values()) == out['totalMs']


def test_stage_timings_without_marks_and_unknown_percent():
    assert stage_timings(0.0, [], 0.25, cold=False) == {'cold': False, 'totalMs': 250, 'stagesMs': {'finish': 250}}
    assert 'to_50' in stage_timings(0.0, [(50, 0.1)], 0.2, cold=False)['stagesMs']
