"""
Multi-signal shape validation for answer-bubble marks.

Answer-bubble scope only (backend/omr/scanner.py's question loop) — never
imported by, or coupled to, roll-number/program/testName decoding. Pure,
stateless functions operating on an already-located bubble (cx, cy, radius_px
from the template) plus the same ink-emphasis gray plane
backend/omr/bubble_detector.py already samples for intensity metrics.

Adds the shape-based evidence the existing intensity-only pipeline lacks:
contour circularity, solidity, mask-overlap completeness, connected-component
fragmentation, radius/position plausibility versus the template. These are
combined with the existing intensity classification (`state` from
confidence.pick_winner) via a fixed, deterministic rule table into a
`finalState` in {'filled', 'empty', 'uncertain', 'invalid'}. Numeric gates are
tunable (ShapeParams); the rule table itself is not — the confidence/shape
scores are diagnostics, the classification is the actual decision.
"""

from __future__ import annotations

import json
import logging
import math
import os
from dataclasses import asdict, dataclass, fields

import cv2
import numpy as np

logger = logging.getLogger(__name__)

_DEFAULT_PARAMS_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bubble_shape_params.json')


@dataclass
class ShapeParams:
    """Tunable knobs for shape validation. Auto-tune target — see
    backend/scripts/omr/dataset_tools/autotune.py. Defaults are a reasonable
    starting point, not a claim of optimality."""

    threshold_strategy: str = 'otsu'  # 'otsu' | 'adaptive'
    adaptive_block_frac: float = 1.6
    adaptive_C: float = 6.0
    morph_kernel: int = 3
    crop_pad_factor: float = 2.0
    disk_radius_factor: float = 0.85
    min_area_frac: float = 0.05
    circularity_min: float = 0.58
    solidity_min: float = 0.62
    completeness_min: float = 0.50
    radius_ratio_lo: float = 0.55
    radius_ratio_hi: float = 1.70
    position_tol_factor: float = 0.55
    max_components_for_valid: int = 2
    min_largest_component_frac: float = 0.50
    # How many of the four secondary gates (circularity, completeness,
    # radiusOk, positionOk) an intensity-'filled' bubble must pass once it has
    # already shown a coherent, non-tick/cross/dot ink blob. Requiring all four
    # threw away real answers: measured on the 10 labelled real-photo sheets,
    # 54 of 56 wrongly-rejected marks failed exactly ONE gate, each by a small
    # margin, with solidity strong on every one. Five noisy signals joined by
    # AND compound their individual false-reject rates; the tick/cross/dot
    # detectors below are what actually separate a mark from a non-mark.
    min_secondary_gates_for_filled: int = 3

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: dict) -> 'ShapeParams':
        known = {f.name for f in fields(cls)}
        return cls(**{k: v for k, v in d.items() if k in known})


def load_default_params(path: str | None = None) -> ShapeParams:
    """Loads persisted tuned params; falls back to dataclass defaults if the
    file is absent or corrupt. Absence is a normal, well-defined state — this
    never raises."""
    target = path or _DEFAULT_PARAMS_PATH
    try:
        with open(target, 'r', encoding='utf-8') as f:
            data = json.load(f)
        return ShapeParams.from_dict(data)
    except FileNotFoundError:
        return ShapeParams()
    except Exception:
        logger.warning('bubble_shape_params.json unreadable at %s — using defaults', target, exc_info=True)
        return ShapeParams()


def _odd(n: float) -> int:
    v = int(round(n))
    return v if v % 2 == 1 else v + 1


def crop_bubble_patch(
    gray: np.ndarray, cx: int, cy: int, radius_px: float, params: ShapeParams
) -> tuple[np.ndarray, int, int] | None:
    """Square crop centered at (cx, cy). Returns (patch, x0, y0) — x0/y0 are
    the crop's top-left offset in full-image coords, for mapping local
    contour points back. None if the crop would be degenerate (out of bounds
    / too small to threshold meaningfully)."""
    side = max(6, int(round(2 * params.crop_pad_factor * radius_px)))
    half = side // 2
    h, w = gray.shape[:2]
    x0, x1 = max(0, cx - half), min(w, cx + half)
    y0, y1 = max(0, cy - half), min(h, cy + half)
    if x1 - x0 < 6 or y1 - y0 < 6:
        return None
    return gray[y0:y1, x0:x1], x0, y0


def local_binary(patch: np.ndarray, params: ShapeParams, radius_px: float) -> np.ndarray:
    """Per-crop threshold (cheap at ~30-50px, unlike the whole-page
    preprocess.best_threshold() search) + morphological open/close using the
    tunable kernel size — auto-tuning morphology is an explicit requirement,
    so this does not reuse preprocess.morphological_clean()'s fixed 3x3."""
    if patch.size == 0:
        return np.zeros_like(patch)
    if params.threshold_strategy == 'adaptive':
        block = max(3, _odd(radius_px * params.adaptive_block_frac))
        shorter_side = min(patch.shape[:2])
        if block >= shorter_side:
            block = _odd(shorter_side - 1) if shorter_side > 3 else 3
        binary = cv2.adaptiveThreshold(
            patch, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV,
            block, params.adaptive_C,
        )
    else:
        _, binary = cv2.threshold(patch, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)

    k = max(1, _odd(params.morph_kernel))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    opened = cv2.morphologyEx(binary, cv2.MORPH_OPEN, kernel, iterations=1)
    closed = cv2.morphologyEx(opened, cv2.MORPH_CLOSE, kernel, iterations=1)
    return closed


def _empty_shape_result(reason: str) -> dict:
    return {
        'circularity': 0.0,
        'solidity': 0.0,
        'extent': 0.0,
        'completeness': 0.0,
        'areaRatio': 0.0,
        'radiusRatio': 0.0,
        'positionOffsetPx': None,
        'nComponents': 0,
        'largestComponentFrac': 0.0,
        'contourGlobal': None,
        'shapeScore': 0.0,
        'contourFound': False,
        'radiusOk': False,
        'positionOk': False,
        'reason': reason,
    }


def shape_signals(
    gray: np.ndarray, cx: int, cy: int, radius_px: float, params: ShapeParams | None = None
) -> dict:
    """Computes all shape signals for one bubble. Never raises — returns a
    zeroed/'reason'-flagged result on any failure (malformed crop, no
    contour), so a single bad bubble can never abort a scan."""
    params = params or load_default_params()
    try:
        cropped = crop_bubble_patch(gray, cx, cy, radius_px, params)
        if cropped is None:
            return _empty_shape_result('out-of-bounds')
        patch, x0, y0 = cropped
        binary = local_binary(patch, params, radius_px)

        ph, pw = patch.shape[:2]
        pcx, pcy = cx - x0, cy - y0

        disk_r = max(1.0, radius_px * params.disk_radius_factor)
        yy, xx = np.ogrid[:ph, :pw]
        disk_mask = (xx - pcx) ** 2 + (yy - pcy) ** 2 <= disk_r ** 2
        disk_area = float(disk_mask.sum())

        binary_bool = binary > 0
        completeness = float((binary_bool & disk_mask).sum() / disk_area) if disk_area > 0 else 0.0

        n_labels, _labels, stats, _centroids = cv2.connectedComponentsWithStats(binary, connectivity=8)
        n_components = max(0, n_labels - 1)
        total_ink = float(binary_bool.sum())
        largest_frac = float(stats[1:, cv2.CC_STAT_AREA].max() / total_ink) if n_components > 0 and total_ink > 0 else 0.0

        contours, _ = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        min_area = params.min_area_frac * math.pi * (disk_r ** 2)
        candidates = []
        for c in contours:
            area = cv2.contourArea(c)
            if area < min_area:
                continue
            m = cv2.moments(c)
            if m['m00'] <= 0:
                continue
            ccx, ccy = m['m10'] / m['m00'], m['m01'] / m['m00']
            dist = math.hypot(ccx - pcx, ccy - pcy)
            candidates.append((dist, area, c))

        if not candidates:
            result = _empty_shape_result('no-contour')
            result['nComponents'] = n_components
            result['largestComponentFrac'] = round(largest_frac, 4)
            result['completeness'] = round(completeness, 4)
            return result

        candidates.sort(key=lambda t: t[0])
        dist, area, contour = candidates[0]

        perimeter = cv2.arcLength(contour, True)
        circularity = float(np.clip(4 * math.pi * area / (perimeter ** 2), 0.0, 1.0)) if perimeter > 0 else 0.0

        hull = cv2.convexHull(contour)
        hull_area = cv2.contourArea(hull)
        solidity = float(np.clip(area / hull_area, 0.0, 1.0)) if hull_area > 0 else 0.0

        bx, by, bw, bh = cv2.boundingRect(contour)
        extent = float(np.clip(area / (bw * bh), 0.0, 1.0)) if bw * bh > 0 else 0.0

        expected_area = math.pi * (disk_r ** 2)
        area_ratio = float(area / expected_area) if expected_area > 0 else 0.0
        radius_ratio = float(math.sqrt(area / math.pi) / disk_r) if area > 0 else 0.0
        position_offset_px = float(dist)

        contour_global = (contour.reshape(-1, 2) + np.array([x0, y0])).tolist()

        radius_ok = params.radius_ratio_lo <= radius_ratio <= params.radius_ratio_hi
        position_ok = position_offset_px <= radius_px * params.position_tol_factor

        shape_score = float(np.clip(
            0.28 * circularity
            + 0.22 * solidity
            + 0.20 * completeness
            + 0.15 * (1.0 - np.clip(abs(radius_ratio - 1.0), 0.0, 1.0))
            + 0.15 * (1.0 - np.clip(position_offset_px / max(radius_px * 2.0, 1e-6), 0.0, 1.0)),
            0.0, 1.0,
        ))

        return {
            'circularity': round(circularity, 4),
            'solidity': round(solidity, 4),
            'extent': round(extent, 4),
            'completeness': round(completeness, 4),
            'areaRatio': round(area_ratio, 4),
            'radiusRatio': round(radius_ratio, 4),
            'positionOffsetPx': round(position_offset_px, 2),
            'nComponents': n_components,
            'largestComponentFrac': round(largest_frac, 4),
            'contourGlobal': contour_global,
            'shapeScore': round(shape_score, 4),
            'contourFound': True,
            'radiusOk': bool(radius_ok),
            'positionOk': bool(position_ok),
            'reason': None,
        }
    except Exception:
        logger.exception('shape_signals failed at (%s, %s)', cx, cy)
        return _empty_shape_result('exception')


def classify_with_shape(
    intensity_state: str, shape: dict, params: ShapeParams | None = None
) -> tuple[str, list[str]]:
    """Deterministic rule table combining the existing intensity classification
    (`state` from confidence.pick_winner / bubble_detector.classify_bubble)
    with the new shape evidence. The rules are fixed; only the numeric gates
    in `params` are auto-tunable. Returns (final_state, reason_codes) where
    final_state is in {'filled', 'empty', 'uncertain', 'invalid'}."""
    params = params or load_default_params()
    reasons: list[str] = []

    contour_found = bool(shape.get('contourFound'))
    circ = shape.get('circularity', 0.0)
    sol = shape.get('solidity', 0.0)
    comp = shape.get('completeness', 0.0)
    radius_ok = shape.get('radiusOk', False)
    position_ok = shape.get('positionOk', False)
    n_components = shape.get('nComponents', 0)
    largest_frac = shape.get('largestComponentFrac', 0.0)

    # A contour CAN be found (and even pass min-area) without it being a real
    # filled bubble — e.g. a tick, cross/X, center-dot, scribble, or the
    # printed ring itself. shape_plausible is the gate for "this crop shows a
    # real, largely-filled ink disk".
    secondary_gates = (
        circ >= params.circularity_min,
        comp >= params.completeness_min,
        bool(radius_ok),
        bool(position_ok),
    )
    secondary_passed = sum(1 for ok in secondary_gates if ok)

    shape_plausible = (
        contour_found
        and sol >= params.solidity_min
        and secondary_passed == len(secondary_gates)
    )
    # Same coherent-blob evidence, allowing a small number of the secondary
    # gates to miss — used ONLY to keep an already intensity-'filled' bubble,
    # never to promote a weak one. See min_secondary_gates_for_filled.
    shape_acceptable = (
        contour_found
        and sol >= params.solidity_min
        # A severely elongated mark is a slash/scribble even when the printed
        # bubble ring makes completeness, radius and position look plausible.
        # Keep a hard circularity floor below the normal tuned gate so mildly
        # imperfect real fills still get the documented one-gate tolerance.
        and circ >= 0.40
        and secondary_passed >= params.min_secondary_gates_for_filled
    )
    fragmented = (
        (n_components - 1) > params.max_components_for_valid
        and largest_frac < params.min_largest_component_frac
    )
    # Tick / slash / thin scribble: elongated low-solidity ink.
    tick_like = contour_found and (circ < 0.40 or sol < 0.45) and comp < 0.55
    # Cross / X: multiple components or very low solidity with decent ink area.
    cross_like = contour_found and (
        (n_components >= 2 and sol < 0.55)
        or (circ < 0.35 and sol < 0.50 and comp >= 0.25)
    )
    # Center-dot / random speck: tiny blob vs expected bubble disk.
    radius_ratio = float(shape.get('radiusRatio') or 0.0)
    dot_like = contour_found and (
        (comp < 0.35 and radius_ratio < 0.70)
        or (radius_ratio < 0.50 and circ >= 0.50)
        # A center dot plus the pre-printed outer ring can be segmented as one
        # deceptively round, oversized bubble. Its sparse interior separates
        # it from a filled disk; multiple components separate it from an
        # ordinary lightly shaded bubble.
        or (
            circ >= 0.75
            and radius_ratio >= 1.30
            and 0.18 <= comp < 0.50
            and n_components >= 2
        )
    )

    # Schools frequently use a clear tick/check inside the intended bubble.
    # It is not circular, but it crosses most of the bubble interior and forms
    # a substantial coherent stroke. Accept that deliberate mark while the
    # sparse center-dot rule above remains rejected.
    deliberate_check = (
        contour_found
        and comp >= 0.55
        and 0.65 <= radius_ratio <= 1.35
        and largest_frac >= 0.65
    )

    if intensity_state == 'filled':
        if deliberate_check and not fragmented:
            return 'filled', ['deliberate-check-mark']
        non_fill_mark = fragmented or tick_like or cross_like or dot_like
        if shape_plausible and not non_fill_mark:
            return 'filled', ['shape-confirmed']
        if shape_acceptable and not non_fill_mark:
            # Coherent ink disk that misses one plausibility gate — keep the
            # answer. Rejecting an intensity-filled bubble needs positive
            # evidence of a non-fill mark, which the checks above provide.
            missed_gates = [
                name for name, ok in zip(
                    ('circularity', 'completeness', 'radius', 'position'), secondary_gates
                ) if not ok
            ]
            return 'filled', ['shape-confirmed-marginal:' + '+'.join(missed_gates)]
        if tick_like:
            reasons.append('tick-or-slash-mark')
            return 'invalid', reasons
        if cross_like:
            reasons.append('cross-or-x-mark')
            return 'invalid', reasons
        if dot_like:
            reasons.append('dot-or-speck-mark')
            return 'invalid', reasons
        if fragmented:
            reasons.append('fragmented-ink-implausible-shape')
            return 'invalid', reasons
        reasons.append('no-contour-but-intensity-filled' if not contour_found else 'shape-below-threshold')
        # Intensity thought it was filled but shape disagrees → not an answer.
        return 'invalid', reasons

    # 'empty' / 'erased' / 'partial' (and any other/unknown intensity state):
    # never promote ticks/dots/crosses into answers. Only a coherent filled
    # disk can disagree with a weak intensity read (→ uncertain for review).
    if shape_plausible and not tick_like and not cross_like and not dot_like and not fragmented:
        reasons.append('shape-shows-coherent-blob-intensity-disagrees')
        return 'uncertain', reasons
    if tick_like:
        reasons.append('tick-or-slash-ignored')
    elif cross_like:
        reasons.append('cross-or-x-ignored')
    elif dot_like:
        reasons.append('dot-or-speck-ignored')
    else:
        reasons.append('no-contour-empty-ok' if not contour_found else 'shape-weak-empty-ok')
    return 'empty', reasons


def annotate_answer_shapes(
    gray: np.ndarray,
    centers: list[tuple[str, int, int]],
    radius_px: float,
    bubbles: dict,
    params: ShapeParams | None = None,
) -> dict:
    """centers is exactly question_centers[qnum] from omr/scanner.py: a list
    of (label, cx, cy). Mutates `bubbles` (== decision['bubbles']) in place,
    adding 'shape' / 'finalState' / 'shapeReasons' per label — existing keys
    are untouched. Returns {label: finalState} for convenience/logging."""
    params = params or load_default_params()
    results = {}
    for label, cx, cy in centers:
        bubble = bubbles.get(label)
        if bubble is None:
            continue
        shape = shape_signals(gray, cx, cy, radius_px, params)
        final_state, reasons = classify_with_shape(bubble.get('state', 'empty'), shape, params)
        # A perspective-skewed or partially clipped filled disk can produce an
        # elongated Otsu contour even though most of the sampled bubble interior
        # is ink. A thin tick/slash cannot physically cover this much area.
        # Trust three independent intensity signals only in this high-coverage
        # case; normal ticks, dots, crosses and handwriting remain shape-gated.
        if (
            bubble.get('state') == 'filled'
            and float(bubble.get('fillRatio') or 0.0) >= 0.65
            and float(bubble.get('darkness') or 0.0) >= 145.0
            and float(bubble.get('localContrast') or 0.0) >= 0.45
            # This rescue is for a coherent filled disk clipped or shifted by
            # perspective, never for the dot/slash case rejected above.
            and float(shape.get('circularity') or 0.0) >= 0.55
            and float(shape.get('solidity') or 0.0) >= 0.70
            # Oversized contours are neighboring handwriting, a grid border,
            # or the black padding outside a cropped sheet—not a bubble fill.
            and 0.50 <= float(shape.get('radiusRatio') or 0.0) <= 1.55
            and 'dot-or-speck-mark' not in reasons
            and final_state != 'filled'
        ):
            final_state = 'filled'
            reasons = ['intensity-confirmed-high-coverage']
        bubble['shape'] = shape
        bubble['finalState'] = final_state
        bubble['shapeReasons'] = reasons
        results[label] = final_state
    return results


def median_question_spacing(question_centers: dict) -> float:
    """Median distance between consecutive option centers across ALL
    questions on the sheet — a per-sheet reference for spacing-anomaly
    detection (a fixed printed grid should have near-uniform spacing)."""
    all_dists = []
    for centers in question_centers.values():
        pts = sorted(((cx, cy) for _, cx, cy in centers), key=lambda p: p[0])
        for i in range(len(pts) - 1):
            all_dists.append(math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]))
    return float(np.median(all_dists)) if all_dists else 0.0


def question_spacing_anomaly(
    centers: list[tuple[str, int, int]], expected_spacing_px: float, tol_factor: float = 0.35
) -> bool:
    """True if this question's option spacing deviates from the sheet-wide
    median by more than tol_factor — a grid-alignment sanity net. Diagnostic
    only (surfaces a warning); never used to reclassify a bubble."""
    if len(centers) < 2 or expected_spacing_px <= 0:
        return False
    pts = sorted(((cx, cy) for _, cx, cy in centers), key=lambda p: p[0])
    dists = [math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) for i in range(len(pts) - 1)]
    if not dists:
        return False
    med = float(np.median(dists))
    return abs(med - expected_spacing_px) > expected_spacing_px * tol_factor
