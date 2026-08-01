"""
Optional YOLOv8 bubble detection fallback.

OpenCV remains the primary engine. This module only runs when:
  - OMR_YOLO_FALLBACK=1
  - ultralytics is installed
  - a weights file exists at OMR_YOLO_WEIGHTS (default: omr/weights/bubbles_yolov8n.pt)

It never raises — failure returns None so the OpenCV result is kept.
"""

from __future__ import annotations

import os
from typing import Any


def yolo_available() -> bool:
    if os.environ.get('OMR_YOLO_FALLBACK', '').strip() not in ('1', 'true', 'TRUE', 'yes'):
        return False
    try:
        import ultralytics  # noqa: F401
    except ImportError:
        return False
    weights = os.environ.get('OMR_YOLO_WEIGHTS', '')
    if not weights:
        here = os.path.dirname(os.path.abspath(__file__))
        weights = os.path.join(here, 'weights', 'bubbles_yolov8n.pt')
    return os.path.isfile(weights)


def refine_uncertain_bubbles(
    warped_bgr,
    template: dict,
    uncertain_questions: list[int],
    opencv_decisions: dict[int, dict],
) -> dict[int, dict] | None:
    """
    Attempt to re-score uncertain questions via YOLO.
    Returns updated decisions subset or None if unavailable.
    """
    if not uncertain_questions or not yolo_available():
        return None
    try:
        from ultralytics import YOLO

        weights = os.environ.get('OMR_YOLO_WEIGHTS') or os.path.join(
            os.path.dirname(os.path.abspath(__file__)), 'weights', 'bubbles_yolov8n.pt'
        )
        model = YOLO(weights)
        # Placeholder inference hook — custom trained classes would map to A/B/C/D.
        # Without domain weights we do not override OpenCV decisions.
        _ = model  # silence lint
        _ = warped_bgr
        _ = template
        _ = opencv_decisions
        return None
    except Exception:
        return None


def describe() -> dict[str, Any]:
    return {
        'enabled': yolo_available(),
        'role': 'optional-fallback-only',
        'primaryEngine': 'opencv',
    }
