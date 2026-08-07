"""
BubbleDetector — the one generic primitive used to read every bubble on the
sheet: roll-number digits, program, test-name, and question answers all
funnel through the same sample()/decide() pair, instead of the previous
engine's several purpose-specific scoring code paths.
"""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from .constants import AMBIGUITY_MARGIN, BUBBLE_SEARCH_RADIUS_FACTOR, MIN_OPTION_CONFIDENCE


@dataclass
class BubbleSample:
    fill_ratio: float  # 0..1 — fraction of the disk that's ink in the binary mask
    darkness: float  # 0..255 — mean (255 - gray) inside the disk
    score: float  # 0..1 combined signal used for winner-take-all


@dataclass
class Decision:
    index: int | None
    confidence: float
    status: str  # 'answered' | 'blank' | 'multi'
    marked_indices: list[int]


class BubbleDetector:
    def sample(
        self, gray: np.ndarray, binary: np.ndarray, cx: float, cy: float, radius_px: float,
    ) -> BubbleSample:
        r = max(3, int(radius_px * BUBBLE_SEARCH_RADIUS_FACTOR))
        h, w = gray.shape[:2]
        x0, x1 = max(0, int(cx - r)), min(w, int(cx + r))
        y0, y1 = max(0, int(cy - r)), min(h, int(cy + r))
        if x1 <= x0 or y1 <= y0:
            return BubbleSample(0.0, 0.0, 0.0)

        gray_patch = gray[y0:y1, x0:x1]
        bin_patch = binary[y0:y1, x0:x1]
        yy, xx = np.ogrid[: gray_patch.shape[0], : gray_patch.shape[1]]
        pcx, pcy = (x1 - x0) / 2.0, (y1 - y0) / 2.0
        mask = (xx - pcx) ** 2 + (yy - pcy) ** 2 <= r ** 2
        if not mask.any():
            return BubbleSample(0.0, 0.0, 0.0)

        gray_vals = gray_patch[mask].astype(np.float32)
        bin_vals = bin_patch[mask]

        darkness = float(np.mean(255.0 - gray_vals))
        fill_ratio = float(np.mean(bin_vals > 0))
        # Blend both signals — darkness alone is fooled by shaded paper,
        # fill_ratio alone is fooled by a faint/incomplete pen stroke.
        score = float(np.clip((darkness / 255.0) * 0.5 + fill_ratio * 0.5, 0.0, 1.0))
        return BubbleSample(fill_ratio=fill_ratio, darkness=darkness, score=score)

    def decide(self, samples: list[BubbleSample]) -> Decision:
        """Winner-take-all with an ambiguity margin: the darkest option only
        counts as 'answered' if it clearly beats the runner-up; anything
        closer than AMBIGUITY_MARGIN is genuinely ambiguous, not a guess."""
        if not samples:
            return Decision(None, 0.0, 'blank', [])

        scores = [s.score for s in samples]
        order = sorted(range(len(scores)), key=lambda i: scores[i], reverse=True)
        best_idx = order[0]
        best_score = scores[best_idx]
        marked = [i for i, s in enumerate(scores) if s >= MIN_OPTION_CONFIDENCE]

        if best_score < MIN_OPTION_CONFIDENCE:
            return Decision(None, round(1.0 - best_score, 3), 'blank', [])

        if len(marked) >= 2:
            second_best = scores[order[1]]
            if best_score - second_best < AMBIGUITY_MARGIN:
                return Decision(None, round(best_score, 3), 'multi', marked)

        return Decision(best_idx, round(best_score, 3), 'answered', [best_idx])
