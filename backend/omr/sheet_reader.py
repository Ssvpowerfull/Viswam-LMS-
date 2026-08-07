"""sheet_reader — reads the fixed Program / Test-Name bubble rows and every
question's answer bubbles via BubbleDetector, assembling the answers /
answerDetails maps plus multi-marked / skipped / uncertain question lists.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .bubble_detector import BubbleDetector
from .constants import UNCERTAIN_CONFIDENCE
from .template_io import bubble_radius_px, template_size


@dataclass
class LabelResult:
    label: str | None
    confidence: float


@dataclass
class SheetReadResult:
    program: LabelResult
    test_name: LabelResult
    answers: dict[str, list[str]] = field(default_factory=dict)
    answer_details: dict[str, dict] = field(default_factory=dict)
    multi_marked: list[int] = field(default_factory=list)
    skipped: list[int] = field(default_factory=list)
    uncertain: list[int] = field(default_factory=list)
    mean_confidence: float = 0.0

    @property
    def answered_count(self) -> int:
        return sum(1 for opts in self.answers.values() if opts)


class SheetReader:
    def __init__(self, detector: BubbleDetector | None = None):
        self.detector = detector or BubbleDetector()

    def read(self, gray: np.ndarray, binary: np.ndarray, template: dict) -> SheetReadResult:
        w, h = template_size(template)
        radius = bubble_radius_px(template)

        program = self._read_label_row(gray, binary, template.get('program', []), w, h, radius)
        test_name = self._read_label_row(gray, binary, template.get('testName', []), w, h, radius)

        answers: dict[str, list[str]] = {}
        answer_details: dict[str, dict] = {}
        multi_marked: list[int] = []
        skipped: list[int] = []
        uncertain: list[int] = []
        confidences: list[float] = []

        for question in template.get('questions', []):
            number = int(question['number'])
            options = question.get('options', [])
            samples = [
                self.detector.sample(gray, binary, opt['x'] * w, opt['y'] * h, radius) for opt in options
            ]
            decision = self.detector.decide(samples)
            confidences.append(decision.confidence)

            key = str(number)
            bubbles = {
                options[i]['label']: {
                    'fillRatio': round(s.fill_ratio, 3),
                    'darkness': round(s.darkness, 1),
                    'confidence': round(s.score, 3),
                }
                for i, s in enumerate(samples)
            }

            if decision.status == 'answered' and decision.index is not None:
                if decision.confidence < UNCERTAIN_CONFIDENCE:
                    uncertain.append(number)
                marked_label = options[decision.index]['label']
                answers[key] = [marked_label]
                answer_details[key] = {
                    'status': 'answered',
                    'confidence': decision.confidence,
                    'marked': [marked_label],
                    'bubbles': bubbles,
                }
            elif decision.status == 'multi':
                multi_marked.append(number)
                marked_labels = [options[i]['label'] for i in decision.marked_indices]
                # Keep all marks — grader awards points only on exact key match.
                answers[key] = marked_labels
                answer_details[key] = {
                    'status': 'multi',
                    'confidence': decision.confidence,
                    'marked': marked_labels,
                    'bubbles': bubbles,
                }
            else:
                skipped.append(number)
                answers[key] = []
                answer_details[key] = {
                    'status': 'blank',
                    'confidence': decision.confidence,
                    'marked': [],
                    'bubbles': bubbles,
                }

        mean_confidence = float(np.mean(confidences)) if confidences else 0.0
        return SheetReadResult(
            program=program,
            test_name=test_name,
            answers=answers,
            answer_details=answer_details,
            multi_marked=multi_marked,
            skipped=skipped,
            uncertain=uncertain,
            mean_confidence=mean_confidence,
        )

    def _read_label_row(self, gray, binary, row, w, h, radius) -> LabelResult:
        if not row:
            return LabelResult(None, 0.0)
        samples = [self.detector.sample(gray, binary, opt['x'] * w, opt['y'] * h, radius) for opt in row]
        decision = self.detector.decide(samples)
        if decision.status == 'answered' and decision.index is not None:
            return LabelResult(row[decision.index]['label'], decision.confidence)
        return LabelResult(None, decision.confidence)
