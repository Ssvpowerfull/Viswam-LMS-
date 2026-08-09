"""Confidence engine — fill + darkness + local contrast + neighbor comparison."""

from __future__ import annotations

import numpy as np

from .constants import (
    AMBIGUITY_CONFIDENCE_MARGIN,
    MIN_OPTION_CONFIDENCE,
    MIN_REL_MARGIN,
    UNCERTAIN_CONFIDENCE,
)
from .bubble_detector import classify_bubble


def option_confidence(
    fill_ratio: float,
    darkness: float,
    darkness_threshold: float,
    local_contrast: float = 0.0,
    neighbor_advantage: float = 0.0,
) -> float:
    """
    Combine signals into 0..1 filledness score.

    Local contrast is weighted heavily — empty bubbles on shaded paper can
    look "dark" in absolute terms but have near-zero ring contrast.
    """
    dark_conf = float(
        np.clip((darkness - darkness_threshold * 0.45) / max(darkness_threshold, 1.0), 0.0, 1.0)
    )
    fill_conf = float(np.clip(fill_ratio / 0.45, 0.0, 1.0))
    contrast_conf = float(np.clip(local_contrast / 0.35, 0.0, 1.0))
    neigh_conf = float(np.clip(neighbor_advantage, 0.0, 1.0))

    return float(
        0.22 * dark_conf
        + 0.20 * fill_conf
        + 0.38 * contrast_conf
        + 0.20 * neigh_conf
    )


def adaptive_option_threshold(option_confidences: list[float], darkness_threshold: float) -> float:
    if not option_confidences:
        return MIN_OPTION_CONFIDENCE
    arr = np.array(option_confidences, dtype=np.float32)
    median_c = float(np.median(arr))
    raised = median_c + 0.18
    otsu_as_conf = option_confidence(0.15, darkness_threshold, darkness_threshold, 0.1, 0.0)
    return float(max(MIN_OPTION_CONFIDENCE, min(0.72, raised), otsu_as_conf * 0.85))


def _neighbor_advantages(darknesses: list[float]) -> list[float]:
    if not darknesses:
        return []
    arr = np.array(darknesses, dtype=np.float32)
    med = float(np.median(arr))
    spread = float(max(arr.max() - med, 12.0))
    return [float(np.clip((d - med) / spread, 0.0, 1.0)) for d in darknesses]


def pick_single(options_scores, threshold):
    """options_scores: list of (label, score). Returns (label_or_None, confidence, ambiguous)."""
    ranked = sorted(options_scores, key=lambda t: -t[1])
    top_label, top_score = ranked[0]
    second_score = ranked[1][1] if len(ranked) > 1 else 0.0
    if top_score < threshold:
        return None, 0.0, False
    margin = top_score - second_score
    ambiguous = margin < MIN_REL_MARGIN
    confidence = float(np.clip(margin / 80.0, 0.0, 1.0)) if not ambiguous else 0.35
    return top_label, confidence, ambiguous


def finalize_roll_number(
    digits: list[str],
    confidences: list[float],
    ambiguous_positions: list[int],
    min_confidence: float,
) -> dict:
    """
    Accept variable-length rolls on a fixed 10-column grid.

    Unmarked columns stay blank (not forced to '0') — inventing zeros caused
    false complete rolls like 0000100000. Teachers may type a short roll.

    Supports both layouts:
      - left-aligned:  filled digits then trailing blanks  (e.g. 2200______)
      - right-aligned: leading blanks then filled digits   (e.g. ________20)
    Gaps inside the filled span keep the roll incomplete.
    """
    raw = [str(d) for d in digits]
    first = next((i for i, d in enumerate(raw) if d != '_'), -1)
    last = -1
    for i, d in enumerate(raw):
        if d != '_':
            last = i

    if first < 0 or last < 0:
        return {
            'rollNumber': '0' if not any(d != '_' for d in raw) else ''.join(raw),
            'display': ''.join(raw),
            'confidence': 0.0,
            'complete': False,
            'reason': 'empty',
            'ambiguousPositions': list(ambiguous_positions),
        }

    used = raw[first : last + 1]
    used_conf = confidences[first : last + 1]

    # Phantom leading zeros: empty columns often latch onto the printed "0"
    # ring. Strip a leading run of 0s when there are 2+ of them, or when a
    # single leading 0 is clearly weaker than the rest of the roll.
    n_lead = 0
    while n_lead < len(used) and used[n_lead] == '0':
        n_lead += 1
    if 0 < n_lead < len(used):
        lead_c = float(np.mean(used_conf[:n_lead])) if used_conf else 0.0
        rest_c = float(np.mean(used_conf[n_lead:])) if used_conf[n_lead:] else 0.0
        if n_lead >= 2 or lead_c < rest_c - 0.08 or lead_c < min_confidence + 0.10:
            used = used[n_lead:]
            used_conf = used_conf[n_lead:]
            first = first + n_lead

    display = ''.join(used)

    if '_' in used:
        gap_positions = [first + i + 1 for i, d in enumerate(used) if d == '_']
        return {
            'rollNumber': display,
            'display': ''.join(raw),
            'confidence': float(np.mean(used_conf)) if used_conf else 0.0,
            'complete': False,
            'reason': 'gaps',
            'ambiguousPositions': gap_positions,
        }

    amb_in_used = [p for p in ambiguous_positions if first + 1 <= p <= last + 1]
    mean_c = float(np.mean(used_conf)) if used_conf else 0.0
    if amb_in_used:
        return {
            'rollNumber': display,
            'display': display,
            'confidence': mean_c,
            'complete': False,
            'reason': 'ambiguous',
            'ambiguousPositions': amb_in_used,
        }

    if mean_c < min_confidence:
        return {
            'rollNumber': display,
            'display': display,
            'confidence': mean_c,
            'complete': False,
            'reason': 'low-confidence',
            'ambiguousPositions': [],
        }

    return {
        'rollNumber': display,
        'display': display,
        'confidence': mean_c,
        'complete': True,
        'reason': 'ok',
        'ambiguousPositions': [],
    }


def pick_winner(
    options_metrics,
    darkness_threshold,
    ambiguity_margin=AMBIGUITY_CONFIDENCE_MARGIN,
    uncertain_floor=UNCERTAIN_CONFIDENCE,
    lc_gate=0.20,
):
    """
    Winner-take-all decoder.

    options_metrics: list of (label, fill_ratio, darkness[, local_contrast])

    lc_gate: minimum ring-relative local_contrast an option must clear to count
    as a genuine second fill for Multiple Marked. Raise this (e.g. to ~0.30)
    when the sheet's warp/alignment is weak — under a shaky registration, ink
    bleed from a neighboring bubble or grid drift can otherwise masquerade as
    a second filled option.
    """
    # Normalize tuples to 4-tuple
    normalized = []
    for item in options_metrics:
        if len(item) >= 4:
            normalized.append((item[0], item[1], item[2], item[3]))
        else:
            normalized.append((item[0], item[1], item[2], 0.0))

    darknesses = [d for _, _, d, _ in normalized]
    advantages = _neighbor_advantages(darknesses)

    bubbles = {}
    scored = []
    for (label, fill_ratio, darkness, local_contrast), adv in zip(normalized, advantages):
        # When ring contrast wasn't measured (legacy 3-tuples / tiny patches),
        # infer a contrast prior from darkness so clear fills aren't under-scored.
        effective_contrast = (
            local_contrast
            if local_contrast > 0.05
            else float(np.clip((darkness - darkness_threshold * 0.5) / 120.0, 0.0, 1.0))
        )
        conf = option_confidence(
            fill_ratio, darkness, darkness_threshold, effective_contrast, adv
        )
        state = classify_bubble(fill_ratio, darkness, darkness_threshold, conf, local_contrast)
        bubbles[label] = {
            'fillRatio': round(float(fill_ratio), 4),
            'darkness': round(float(darkness), 2),
            'localContrast': round(float(local_contrast), 4),
            'neighborAdvantage': round(float(adv), 4),
            'confidence': round(float(conf), 4),
            'state': state,
        }
        # Keep REAL local_contrast for gates; effective_contrast only affects conf.
        scored.append((label, conf, fill_ratio, darkness, state, local_contrast, effective_contrast))

    ranked = sorted(scored, key=lambda t: -t[1])
    top_label, top_conf, top_fill, top_dark, top_state, top_lc, top_eff = ranked[0]
    second_label, second_conf, second_fill, second_dark, _second_state, second_lc, _se = (
        ranked[1] if len(ranked) > 1 else (None, 0.0, 0.0, 0.0, 'empty', 0.0, 0.0)
    )

    threshold = adaptive_option_threshold([c for _, c, _, _, _, _, _ in scored], darkness_threshold)

    # Real pen marks need ring contrast. Unit tests pass lc=0 and rely on darkness;
    # accept inferred contrast only when measured lc was unavailable (exactly 0 and
    # darkness clearly dominates siblings).
    # Loosened from 0.20 — was rejecting genuine marks with modest but real
    # ring contrast on good-quality scans as blank. Needs re-validation.
    measured_contrast_ok = top_lc >= 0.17
    # Unit tests / legacy 3-tuples pass lc=0 — accept strong absolute fills.
    inferred_ok = (
        top_lc < 0.05
        and top_eff >= 0.45
        and top_fill >= 0.35
        and top_dark >= darkness_threshold * 1.15
    )
    # Soft center-dot marks: modest ring contrast but clear sibling dominance.
    soft_single_ok = (
        top_lc >= 0.18
        and top_dark >= 40.0
        and top_dark >= second_dark + 8.0
        and (second_lc < 0.14 or second_dark < top_dark * 0.65)
    )
    if top_conf < threshold or not (measured_contrast_ok or inferred_ok or soft_single_ok):
        blank_conf = float(np.clip(1.0 - top_conf, 0.0, 1.0))
        status = 'erased' if top_state == 'erased' else 'blank'
        return {
            'marked': [],
            'answer': None,
            'status': status,
            'confidence': round(blank_conf, 4),
            'confidencePct': round(blank_conf * 100, 1),
            'threshold': round(threshold, 4),
            'bubbles': bubbles,
        }

    def _option_clearly_filled(conf, fill, dark, lc, eff) -> bool:
        if conf < threshold:
            return False
        contrast_ok = (
            lc >= lc_gate
            or (lc < 0.05 and fill >= 0.35 and dark >= darkness_threshold * 1.15)
            or (eff >= 0.45 and fill >= 0.35 and dark >= darkness_threshold * 1.15)
        )
        return contrast_ok and fill >= 0.25 and dark >= darkness_threshold * 0.82

    # Collect every option that is a genuine strong fill and near-parity with
    # the darkest one. Supports Super Admin keys with 2, 3, or 4 correct
    # answers (A–D). Weak neighbor-bleed fills are excluded by the parity bar.
    marked: list[str] = []
    for label, conf, fill, dark, _state, lc, eff in ranked:
        if not _option_clearly_filled(conf, fill, dark, lc, eff):
            continue
        # Must look about as dark/confident as the top mark — not a faint bleed.
        if dark < top_dark * 0.78:
            continue
        if (top_conf - conf) > max(ambiguity_margin * 2.0, 0.22) and fill < 0.32:
            continue
        marked.append(label)
        if len(marked) >= 4:  # sheet only has A–D
            break

    if len(marked) >= 2:
        # True multi needs TWO strong pen fills. Misaligned grids often light
        # 2–4 options weakly and used to flood the teacher "unsure" popup.
        strong_multi = []
        for label in marked:
            for lab, conf, fill, dark, _state, lc, eff in ranked:
                if lab != label:
                    continue
                if (
                    fill >= 0.42
                    and dark >= top_dark * 0.90
                    and lc >= max(lc_gate, 0.28)
                    and (top_conf - conf) <= ambiguity_margin * 1.8
                ):
                    strong_multi.append(label)
                break

        if len(strong_multi) >= 2:
            # Genuine multi-mark (2–4 strong fills). Weak bleed no longer counts.
            multi_conf = float(
                min(top_conf, 1.0 - max(0.0, top_conf - (ranked[1][1] if len(ranked) > 1 else 0.0)))
            )
            return {
                'marked': strong_multi,
                'answer': None,
                'status': 'multi',
                'confidence': round(multi_conf, 4),
                'confidencePct': round(multi_conf * 100, 1),
                'threshold': round(threshold, 4),
                'bubbles': bubbles,
            }

        # Second option was only a bleed / soft neighbor — keep top alone.
        marked = [top_label]

    margin = top_conf - second_conf
    consistency = float(np.clip(0.35 * top_fill + 0.65 * max(top_lc, top_eff * 0.5), 0, 1))
    question_conf = float(
        np.clip(
            0.40 * top_conf
            + 0.35 * np.clip(margin / 0.30, 0.0, 1.0)
            + 0.25 * consistency,
            0.0,
            1.0,
        )
    )

    # Loosened from 0.62 — was marking confidently-single-filled questions
    # 'uncertain' on good-quality scans. Needs re-validation.
    accept_floor = min(uncertain_floor, 0.56)
    if question_conf < accept_floor:
        return {
            'marked': [],
            'answer': None,
            'status': 'uncertain',
            'confidence': round(question_conf, 4),
            'confidencePct': round(question_conf * 100, 1),
            'threshold': round(threshold, 4),
            'bubbles': bubbles,
            'candidate': top_label,
        }

    return {
        'marked': [top_label],
        'answer': top_label,
        'status': 'answered',
        'confidence': round(question_conf, 4),
        'confidencePct': round(question_conf * 100, 1),
        'threshold': round(threshold, 4),
        'bubbles': bubbles,
    }


def to_enterprise_answer(question: int, decision: dict) -> dict:
    return {
        'question': question,
        'answer': decision.get('answer')
        if decision.get('status') == 'answered'
        else ('UNCERTAIN' if decision.get('status') == 'uncertain' else None),
        'confidence': decision.get('confidencePct', round(float(decision.get('confidence', 0)) * 100, 1)),
        'status': decision.get('status'),
        'marked': decision.get('marked') or [],
        'candidate': decision.get('candidate'),
    }
