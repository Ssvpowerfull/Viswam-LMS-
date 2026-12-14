"""OMR-05: per-stage timings for one scan, built from the scanner's progress events."""
from __future__ import annotations

# Progress percent reported by scanner.py at the END of each stage -> name of the stage that just finished.
STAGE_ENDING_AT = {
    15: 'startup',
    20: 'load',
    40: 'normalize',
    60: 'align',
    80: 'measure',
    88: 'interpret',
}


def stage_timings(started: float, marks: list[tuple[int, float]], finished: float, cold: bool) -> dict:
    """`marks` are (percent, perf_counter time) pairs in the order the scanner reported them."""
    stages: dict[str, int] = {}
    previous = started
    for percent, at in marks:
        name = STAGE_ENDING_AT.get(percent, f'to_{percent}')
        stages[name] = stages.get(name, 0) + round((at - previous) * 1000)
        previous = at
    stages['finish'] = round((finished - previous) * 1000)
    return {'cold': cold, 'totalMs': round((finished - started) * 1000), 'stagesMs': stages}
