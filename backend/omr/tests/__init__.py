"""Fast, synthetic unit tests for the answer-bubble shape/debug modules.

Standalone-script convention (matches backend/scripts/omr/test_omr_scanner.py) —
no pytest dependency. Each test_*.py exposes a run() -> bool and is also
directly executable via `python -m omr.tests.test_bubble_shape`.
"""
