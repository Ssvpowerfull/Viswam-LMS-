"""RollNumberDetector — reads every roll-number digit column via
BubbleDetector against template.rollNumber[]."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .bubble_detector import BubbleDetector
from .template_io import bubble_radius_px, template_size


@dataclass
class RollNumberResult:
    roll_number: str  # '?' in place of any unresolved digit
    complete: bool
    confidence: float
    ambiguous_positions: list[int]


class RollNumberDetector:
    def __init__(self, detector: BubbleDetector | None = None):
        self.detector = detector or BubbleDetector()

    def read(self, gray: np.ndarray, binary: np.ndarray, template: dict) -> RollNumberResult:
        w, h = template_size(template)
        radius = bubble_radius_px(template)

        digits: list[str] = []
        confidences: list[float] = []
        ambiguous: list[int] = []

        for column in template.get('rollNumber', []):
            options = column.get('options', [])
            samples = [
                self.detector.sample(gray, binary, opt['x'] * w, opt['y'] * h, radius) for opt in options
            ]
            decision = self.detector.decide(samples)
            position = int(column.get('position', len(digits)))
            confidences.append(decision.confidence)
            if decision.status == 'answered' and decision.index is not None:
                digits.append(str(options[decision.index]['digit']))
            else:
                digits.append('?')
                ambiguous.append(position)

        roll_number = ''.join(digits)
        expected_digits = int(template.get('rollNumberDigits', len(digits)))
        complete = '?' not in roll_number and len(roll_number) == expected_digits
        mean_confidence = float(np.mean(confidences)) if confidences else 0.0

        return RollNumberResult(
            roll_number=roll_number,
            complete=complete,
            confidence=mean_confidence,
            ambiguous_positions=ambiguous,
        )
