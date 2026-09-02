"""
Header-field decoding helpers — roll columns, program, and test name.

Phone photos often mis-register the dense header grids while the answer
block still warps acceptably. These helpers re-locate marks with wide ink
search and vertical-strip peak picking instead of trusting per-column ring
offsets on the 10-row roll lattice.
"""

from __future__ import annotations

import numpy as np

from .bubble_detector import _metrics_at, build_darkness_map, header_mark_score, px_from_norm


def header_ink_score(fill_ratio: float, darkness: float, local_contrast: float) -> float:
    """Score a header bubble for *pen ink*, not printed ring structure.

    Printed digit rings can look dark with high fill but low local contrast
    relative to the ring background. Real pen marks raise both.
    """
    lc = float(np.clip(local_contrast, 0.0, 1.0))
    fill = float(np.clip(fill_ratio, 0.0, 1.0))
    dark = float(max(darkness, 0.0))
    contrast_weight = 0.30 + 0.70 * min(lc / 0.50, 1.0)
    return dark * contrast_weight + fill * 22.0


def _strip_pick_column(
    header_gray: np.ndarray,
    option_points: list[tuple[str, float, float]],
    width: int,
    height: int,
    radius_px: float,
    dy: int = 0,
) -> tuple[str | None, float, float, float]:
    """Darkest row in a vertical strip -> nearest digit/label row."""
    if not option_points:
        return None, 0.0, 0.0, 0.0
    ys = [px_from_norm(nx, ny, width, height)[1] + dy for _, nx, ny in option_points]
    xs = [px_from_norm(nx, ny, width, height)[0] for _, nx, ny in option_points]
    cx = int(np.median(xs))
    pad_x = max(10, int(round(radius_px * 0.55)))
    pad_y = max(12, int(round(radius_px * 0.50)))
    dark_map = build_darkness_map(header_gray, radius_px)
    x0, x1 = max(0, cx - pad_x), min(dark_map.shape[1], cx + pad_x + 1)
    y0, y1 = max(0, int(min(ys) - pad_y)), min(dark_map.shape[0], int(max(ys) + pad_y + 1))
    strip = dark_map[y0:y1, x0:x1]
    if strip.size == 0:
        return None, 0.0, 0.0, 0.0
    row_max = strip.max(axis=1)
    peaks = sorted(enumerate(row_max), key=lambda t: -float(t[1]))
    my, top_d = peaks[0]
    top_d = float(top_d)
    med = float(np.median(strip))
    if top_d < 82.0 or top_d < 1.75 * max(med, 1.0):
        return None, 0.0, 0.0, 0.0
    mark_y = y0 + int(my)
    template_ys = [px_from_norm(nx, ny, width, height)[1] + dy for _, nx, ny in option_points]
    distances = sorted(
        (abs(mark_y - y), name) for (name, _, _), y in zip(option_points, template_ys)
    )
    label = distances[0][1]
    row_gap = (distances[1][0] - distances[0][0]) if len(distances) > 1 else 99.0
    ambiguous = row_gap < 14.0
    margin = top_d - med
    conf = float(np.clip(margin / max(top_d, 1.0), 0.45, 1.0))
    if margin >= 95.0 and row_gap >= 12.0:
        ambiguous = False
        conf = max(conf, 0.78)
    elif ambiguous:
        conf = min(conf, 0.35)
    return label, conf, margin, float(row_gap)


def pick_labeled_field(options_scores: list[tuple[str, float]]) -> tuple[str | None, float, bool]:
    """Pick program/test from template label scores (single mark expected)."""
    ranked = sorted(options_scores, key=lambda t: -float(t[1]))
    if not ranked or ranked[0][1] < 42.0:
        return None, 0.0, False

    label, top = ranked[0]
    second = float(ranked[1][1]) if len(ranked) > 1 else 0.0
    third = float(ranked[2][1]) if len(ranked) > 2 else 0.0
    margin = top - second
    ratio = top / max(second, 1.0)
    ambiguous = margin < max(12.0, top * 0.12) or ratio < 1.15
    if top >= 100.0 and margin >= 4.0:
        ambiguous = False
    elif top >= 100.0 and (top - third) >= 40.0 and margin >= 1.0:
        # Pen mark vs neighbouring printed row (e.g. Risers+ vs Eduapt).
        ambiguous = False
    conf = float(np.clip(margin / 80.0, 0.0, 1.0)) if not ambiguous else 0.35
    if ambiguous:
        return None, conf, True
    return label, conf, False


def decode_labeled_field_mark(
    header_gray: np.ndarray,
    entries: list[dict],
    width: int,
    height: int,
    radius_px: float,
    point_fn,
    *,
    search: int = 14,
) -> tuple[str | None, float, bool, list[tuple[str, float]]]:
    """Per-template-label ink search using coverage-gated mark scores."""
    opts: list[tuple[str, float]] = []
    for entry in entries:
        label = str(entry.get('label') or '')
        cx, cy = point_fn(float(entry['x']), float(entry['y']))
        best = 0.0
        for dy in range(-search, search + 1, 2):
            for dx in range(-search, search + 1, 2):
                fr, d, lc = _metrics_at(header_gray, cx + dx, cy + dy, radius_px)
                best = max(best, header_mark_score(fr, d, lc))
        opts.append((label, best))
    label, conf, ambiguous = pick_labeled_field(opts)
    return label, conf, ambiguous, opts


def decode_roll_columns_strip(
    header_gray: np.ndarray,
    roll_columns: list[list[dict]],
    width: int,
    height: int,
    radius_px: float,
    *,
    dy_min: int = -36,
    dy_max: int = 8,
    dy_step: int = 2,
) -> tuple[list[str], list[float], list[int], list[float]]:
    """Decode each roll column via its own vertical strip (independent dy)."""
    digits: list[str] = []
    confs: list[float] = []
    ambiguous: list[int] = []
    margins: list[float] = []

    for col_idx, col in enumerate(roll_columns):
        options = [(str(o['digit']), float(o['x']), float(o['y'])) for o in col.get('options') or []]
        best: tuple[float, int, str, float, float, float] | None = None
        for dy in range(dy_min, dy_max + 1, dy_step):
            label, conf, margin, row_gap = _strip_pick_column(
                header_gray, options, width, height, radius_px, dy=dy
            )
            if label is None:
                continue
            score = margin + 0.02 * conf * 100.0 + 0.35 * min(row_gap, 24.0)
            if best is None or score > best[0]:
                best = (score, dy, label, conf, margin, row_gap)
        if best is None:
            digits.append('_')
            confs.append(0.0)
            margins.append(0.0)
            continue
        _, _, label, conf, margin, _row_gap = best
        margins.append(margin)
        if conf < 0.36:
            digits.append(label)
            ambiguous.append(col_idx + 1)
        else:
            digits.append(label)
        confs.append(conf)

    return digits, confs, ambiguous, margins


def decode_labeled_field_wide(
    header_gray: np.ndarray,
    entries: list[dict],
    width: int,
    height: int,
    radius_px: float,
    *,
    search: int = 18,
    dy_min: int = -28,
    dy_max: int = 28,
    dy_step: int = 2,
) -> tuple[str | None, float, bool, list[tuple[str, float]]]:
    """Wide ink search (+ shared vertical shift) for program / test-name rows."""
    if not entries:
        return None, 0.0, False, []

    best_pick: tuple[float, str, float, bool, list[tuple[str, float]]] | None = None

    for dy in range(dy_min, dy_max + 1, dy_step):
        opts: list[tuple[str, float]] = []
        for entry in entries:
            label = str(entry.get('label') or '')
            cx, cy = px_from_norm(float(entry['x']), float(entry['y']), width, height)
            cy += dy
            best_score = 0.0
            best_lc = 0.0
            for dx in range(-search, search + 1, 3):
                for yoff in range(-search, search + 1, 3):
                    fr, d, lc = _metrics_at(header_gray, cx + dx, cy + yoff, radius_px)
                    sc = header_ink_score(fr, d, lc)
                    if sc > best_score:
                        best_score = sc
                        best_lc = float(lc)
            opts.append((label, best_score))
        ranked = sorted(opts, key=lambda t: -t[1])
        if not ranked or ranked[0][1] < 42.0:
            continue
        top_label, top_score = ranked[0]
        second_score = ranked[1][1] if len(ranked) > 1 else 0.0
        margin = top_score - second_score
        ratio = top_score / max(second_score, 1.0)
        ambiguous = margin < max(16.0, top_score * 0.16) or ratio < 1.22
        pick_score = margin + 0.01 * top_score
        if best_pick is None or pick_score > best_pick[0]:
            conf = float(np.clip(margin / 80.0, 0.0, 1.0)) if not ambiguous else 0.35
            best_pick = (pick_score, top_label, conf, ambiguous, opts)

    if best_pick is None:
        return None, 0.0, False, []

    _, label, conf, ambiguous, opts = best_pick
    if ambiguous:
        return None, conf, True, opts
    return label, conf, False, opts
