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


def pick_header_single(options_scores, threshold):
    """Decode Program/Test Name without turning a weak winner into a label.

    Header tables contain printed text and box lines close to the bubbles.  A
    locally shifted sample can therefore clear the absolute ink threshold and
    still be the wrong row.  ``pick_single`` is intentionally permissive for
    roll digits, but Program/Test Name have only one mark and must also show a
    decisive lead over every other row.

    Returns the same tuple as :func:`pick_single`.  A non-decisive winner is
    reported as ambiguous (and no label) so callers can try their safer
    alignment fallbacks instead of confidently returning the neighbouring
    program/test.
    """
    ranked = sorted(options_scores, key=lambda t: -float(t[1]))
    if not ranked:
        return None, 0.0, False

    label, confidence, ambiguous = pick_single(options_scores, threshold)
    if label is None:
        return None, 0.0, ambiguous

    top = float(ranked[0][1])
    second = float(ranked[1][1]) if len(ranked) > 1 else 0.0
    margin = top - second
    ratio = top / max(second, 1.0)

    # Require both an absolute separation and proportional dominance.  The
    # thresholds are deliberately below the supplied-sheet evidence
    # (Program 134 vs 37; Test 149 vs 37) while rejecting near-ties caused by
    # a shifted sample landing between adjacent header rows.
    decisive = margin >= max(20.0, top * 0.18) and ratio >= 1.25
    if not decisive:
        return None, 0.0, True

    return label, confidence, ambiguous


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
            'rollNumber': '',
            'display': ''.join(raw),
            'confidence': 0.0,
            'complete': False,
            'reason': 'empty',
            'ambiguousPositions': list(ambiguous_positions),
        }

    used = raw[first : last + 1]
    used_conf = confidences[first : last + 1]

    # Phantom leading zeros: empty columns often latch onto the printed "0"
    # ring. Only strip a *weak* leading run — never eat real interior zeros
    # inside rolls like 2600016054 (those are not leading).
    n_lead = 0
    while n_lead < len(used) and used[n_lead] == '0':
        n_lead += 1
    if 0 < n_lead < len(used):
        lead_c = float(np.mean(used_conf[:n_lead])) if used_conf else 0.0
        rest_c = float(np.mean(used_conf[n_lead:])) if used_conf[n_lead:] else 0.0
        # Require clearly weaker leading zeros (or 3+ phantom zeros).
        if n_lead >= 3 or lead_c < rest_c - 0.15 or lead_c < min_confidence:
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

    # Every digit in the span has to stand on its own. A mean hides one bad
    # column behind its neighbours: a roll read as "0130" averaged 0.68 and
    # passed while its last digit sat at 0.41 — and that roll belonged to a
    # sheet whose actual number was 29. A roll goes on a student's paper, so
    # one unconvincing digit makes the whole thing worth a teacher's glance.
    weak_positions = [
        first + i + 1 for i, c in enumerate(used_conf) if float(c) < min_confidence
    ]
    if mean_c < min_confidence or weak_positions:
        return {
            'rollNumber': display,
            'display': display,
            'confidence': mean_c,
            'complete': False,
            'reason': 'low-confidence',
            'ambiguousPositions': weak_positions,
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

    # Real answers must look like a filled bubble — not a tick, cross, center
    # dot, or stray ink speck. Require both ring contrast and enough of the
    # disk covered by ink (fill_ratio).
    MIN_ANSWER_FILL = 0.28
    measured_contrast_ok = top_lc >= 0.17 and top_fill >= MIN_ANSWER_FILL
    # Unit tests / legacy 3-tuples pass lc=0 — accept only strong absolute fills.
    inferred_ok = (
        top_lc < 0.05
        and top_eff >= 0.45
        and top_fill >= 0.35
        and top_dark >= darkness_threshold * 1.15
    )
    # Phone photos often lift the adaptive confidence threshold (neighbors
    # look partially filled from grid bleed) while the darkest option still
    # has clear pen evidence — accept that absolute signal directly.
    absolute_pen_fill = (
        top_fill >= 0.36
        and top_dark >= 62.0
        and top_lc >= 0.16
        and top_state in ('filled', 'partial')
        and (top_state == 'filled' or top_fill >= 0.40)
    )
    # Intentionally NO soft-dot path: a dark center speck with low fill_ratio
    # must not count as an answer (user rule: ticks/crosses/dots/random ink
    # are not answers).
    answer_dark_floor = darkness_threshold * 1.05
    if (
        not absolute_pen_fill
        and (
            top_conf < threshold
            or top_dark < answer_dark_floor
            or top_fill < MIN_ANSWER_FILL
            or not (measured_contrast_ok or inferred_ok)
        )
    ):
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

    def _option_clearly_filled(conf, fill, dark, lc, eff, contrast_floor=None) -> bool:
        floor = lc_gate if contrast_floor is None else contrast_floor
        if conf < threshold and not (
            absolute_pen_fill
            and fill >= MIN_ANSWER_FILL
            and dark >= 62.0
        ):
            return False
        # Area coverage gate — rejects ticks/dots that only darken a few pixels.
        if fill < MIN_ANSWER_FILL:
            return False
        contrast_ok = (
            lc >= floor
            or (lc < 0.05 and fill >= 0.35 and dark >= darkness_threshold * 1.15)
            or (eff >= 0.40 and fill >= 0.35 and dark >= darkness_threshold * 1.10)
        )
        return contrast_ok and dark >= answer_dark_floor

    # Softer contrast floor when collecting multi peers — zone_aligned used to
    # raise lc_gate to 0.35 and drop real second fills (Q11–13) that still had
    # clear ink (lc ~0.28–0.34).
    multi_contrast_floor = min(lc_gate, 0.22)

    # Collect every option that is a genuine strong fill and near-parity with
    # the darkest one. Supports Super Admin keys with 2, 3, or 4 correct
    # answers (A–D). Weak neighbor-bleed fills are excluded by the parity bar.
    marked: list[str] = []
    for label, conf, fill, dark, _state, lc, eff in ranked:
        if not _option_clearly_filled(conf, fill, dark, lc, eff, multi_contrast_floor):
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
        # True multi needs TWO real pen fills. Misaligned grids can light
        # neighbors weakly — require fill+dark parity, but don't demand the
        # ultra-high local-contrast bar that was dropping real multi marks
        # in column 1 (Q11–13) while still catching Q31+/Q51+.
        strong_multi = []
        multi_lc_floor = max(multi_contrast_floor, 0.16)
        for label in marked:
            for lab, conf, fill, dark, _state, lc, eff in ranked:
                if lab != label:
                    continue
                if (
                    fill >= 0.42
                    and dark >= top_dark * 0.82
                    and (lc >= max(multi_lc_floor, 0.24) or (eff >= 0.45 and fill >= 0.45))
                    and (top_conf - conf) <= max(ambiguity_margin * 2.0, 0.22)
                ):
                    strong_multi.append(label)
                break

        if len(strong_multi) >= 2:
            # Genuine multi-mark (2–4 strong fills).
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

        # Weak second fill (neighbor bleed / printed ring in column 1) used to
        # be promoted to multi and opened the teacher popup on every sheet
        # (typically Q11–Q13). Keep the darkest option only unless two fills
        # both cleared the strong_multi bar above.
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
    if absolute_pen_fill:
        accept_floor = min(accept_floor, 0.48)
    if question_conf < accept_floor:
        # Only flag 'uncertain' when there is a clear pen-like mark that we
        # still cannot accept. Print noise / grid drift → blank (no teacher
        # popup). Teachers should only be interrupted for real misreads.
        looks_like_partial_ink = absolute_pen_fill or (
            top_fill >= 0.35
            and top_lc >= 0.20
            and top_dark >= max(48.0, darkness_threshold * 1.05)
            and top_conf >= max(threshold * 0.85, 0.40)
        )
        if not looks_like_partial_ink:
            blank_conf = float(np.clip(1.0 - top_conf, 0.0, 1.0))
            return {
                'marked': [],
                'answer': None,
                'status': 'blank',
                'confidence': round(blank_conf, 4),
                'confidencePct': round(blank_conf * 100, 1),
                'threshold': round(threshold, 4),
                'bubbles': bubbles,
                'candidate': top_label,
            }
        if absolute_pen_fill and top_state in ('filled', 'partial'):
            return {
                'marked': [top_label],
                'answer': top_label,
                'status': 'answered',
                'confidence': round(max(question_conf, 0.58), 4),
                'confidencePct': round(max(question_conf, 0.58) * 100, 1),
                'threshold': round(threshold, 4),
                'bubbles': bubbles,
            }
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
    marked = list(decision.get('marked') or [])
    status = decision.get('status')
    # `marked` is the canonical post-validation verdict.  Shape validation can
    # narrow an intensity multi-mark to one confirmed bubble, so the earlier
    # `answer` field may be stale (usually None).  Never expose contradictory
    # rows such as status=answered, marked=['C'], answer=None.
    answer = marked[0] if status == 'answered' and len(marked) == 1 else None
    return {
        'question': question,
        'answer': answer if status == 'answered' else ('UNCERTAIN' if status == 'uncertain' else None),
        'confidence': decision.get('confidencePct', round(float(decision.get('confidence', 0)) * 100, 1)),
        'status': status,
        'marked': marked,
        'candidate': decision.get('candidate'),
    }
