"""Estimate (dx, dy) offsets after warp using printed bubble rings / pen marks."""

from __future__ import annotations

import cv2
import numpy as np

from .bubble_detector import _metrics_at, px_from_norm
from .template_loader import bubble_radius_px, template_size

# Answer columns on the Viswam 100-q sheet.
ANSWER_COLUMNS = (
    (1, 25),
    (26, 50),
    (51, 75),
    (76, 100),
)


def _make_ring_kernel(radius_px: float) -> np.ndarray:
    r = max(6, int(round(radius_px)))
    size = 2 * r + 7
    c = size // 2
    ring = np.full((size, size), 255, np.uint8)
    cv2.circle(ring, (c, c), r, 40, 2, lineType=cv2.LINE_AA)
    return cv2.GaussianBlur(ring, (3, 3), 0)


def _best_offset_at(
    gray: np.ndarray,
    cx: int,
    cy: int,
    rad: float,
    search: int,
    step: int,
) -> tuple[float, int, int, float, float]:
    best = None
    for dy in range(-search, search + 1, step):
        for dx in range(-search, search + 1, step):
            fr, d, lc = _metrics_at(gray, cx + dx, cy + dy, rad)
            score = d * (0.4 + 0.6 * lc) + fr * 40.0
            if best is None or score > best[0]:
                best = (score, dx, dy, lc, d)
    return best  # type: ignore[return-value]


def _is_strong_pen(lc: float, darkness: float, header: bool = False) -> bool:
    if header:
        return lc >= 0.50 and darkness >= 150
    if lc >= 0.42 and darkness >= 160:
        return True
    if lc >= 0.45 and darkness >= 95:
        return True
    return False


def _mean_ring_score(
    gray: np.ndarray,
    kernel: np.ndarray,
    points: list[tuple[int, int]],
    tx: int,
    ty: int,
) -> float | None:
    """Average TM_CCOEFF_NORMED of empty rings at template+(tx,ty)."""
    half = kernel.shape[0] // 2
    cr = max(3, half // 3)
    h, w = gray.shape[:2]
    scores: list[float] = []
    for cx, cy in points:
        x = int(cx + tx)
        y = int(cy + ty)
        x0, y0 = x - half, y - half
        x1, y1 = x0 + kernel.shape[1], y0 + kernel.shape[0]
        if x0 < 0 or y0 < 0 or x1 > w or y1 > h:
            continue
        if y - cr < 0 or x - cr < 0 or y + cr >= h or x + cr >= w:
            continue
        # Skip filled centres — student ink is not geometry
        if float(np.mean(gray[y - cr : y + cr + 1, x - cr : x + cr + 1])) < 130:
            continue
        window = gray[y0:y1, x0:x1]
        scores.append(float(cv2.matchTemplate(window, kernel, cv2.TM_CCOEFF_NORMED)[0, 0]))
    if len(scores) < max(6, len(points) // 4):
        return None
    return float(np.mean(scores))


def _best_ring_translation(
    gray: np.ndarray,
    points: list[tuple[int, int]],
    radius_px: float,
    search: int = 28,
) -> tuple[int, int, float]:
    """
    Coarse-to-fine empty-ring translation search.

    Points are expected in question-major order (A,B,C,D repeating). We keep
    whole questions when subsampling so A/B/C/D stay balanced — a flat stride
    biases the mean and locks onto false peaks.
    """
    if len(points) < 8:
        return 0, 0, -1.0

    kernel = _make_ring_kernel(radius_px)
    # Group into option-quartets (one question) when possible
    if len(points) % 4 == 0 and len(points) >= 40:
        blocks = [points[i : i + 4] for i in range(0, len(points), 4)]
        # Aim for ~40–52 points
        every = 2 if len(blocks) >= 20 else 1
        pts = [p for block in blocks[::every] for p in block]
    else:
        pts = points

    origin = _mean_ring_score(gray, kernel, pts, 0, 0)
    if origin is None:
        origin = -1.0

    def _score_at(tx: int, ty: int) -> float | None:
        sc = _mean_ring_score(gray, kernel, pts, tx, ty)
        if sc is None:
            return None
        # Mild magnitude prior — far false peaks (grid lines / wrong column)
        # often outscore the true local ring lock on soft warps.
        return float(sc) - 0.00045 * (abs(tx) + abs(ty))

    best = (_score_at(0, 0) or origin, 0, 0)
    coarse = 4
    for ty in range(-search, search + 1, coarse):
        for tx in range(-search, search + 1, coarse):
            if tx == 0 and ty == 0:
                continue
            sc = _score_at(tx, ty)
            if sc is not None and sc > best[0]:
                best = (sc, tx, ty)

    _, tx0, ty0 = best
    for ty in range(ty0 - coarse, ty0 + coarse + 1, 2):
        for tx in range(tx0 - coarse, tx0 + coarse + 1, 2):
            sc = _score_at(tx, ty)
            if sc is not None and sc > best[0]:
                best = (sc, tx, ty)

    _, tx0, ty0 = best
    for ty in range(ty0 - 2, ty0 + 3):
        for tx in range(tx0 - 2, tx0 + 3):
            sc = _score_at(tx, ty)
            if sc is not None and sc > best[0]:
                best = (sc, tx, ty)

    # Return raw ring score (without magnitude prior) for accept/reject checks
    raw = _mean_ring_score(gray, kernel, pts, best[1], best[2])
    return best[1], best[2], float(raw if raw is not None else best[0])


def estimate_grid_offset(
    gray: np.ndarray, template: dict, search: int = 12, step: int = 3
) -> tuple[int, int, int]:
    """
    Find median (dx, dy) where filled *answer* bubbles are strongest.

    Returns (dx, dy, n_strong). (0,0,0) if not enough evidence.
    """
    W, H = template_size(template)
    rad = bubble_radius_px(template)
    offsets: list[tuple[int, int]] = []

    # Subsample questions — full 400-option search at ±28 was a multi-second stall
    questions = template.get("questions") or []
    for qi, q in enumerate(questions):
        if qi % 2:
            continue
        for opt in q.get("options") or []:
            cx, cy = px_from_norm(opt["x"], opt["y"], W, H)
            best = _best_offset_at(gray, cx, cy, rad, search, step)
            if best and _is_strong_pen(best[3], best[4]):
                offsets.append((best[1], best[2]))

    if len(offsets) < 8:
        return 0, 0, len(offsets)

    dx = int(round(float(np.median([o[0] for o in offsets]))))
    dy = int(round(float(np.median([o[1] for o in offsets]))))
    return dx, dy, len(offsets)


def estimate_column_shear(
    gray: np.ndarray,
    template: dict,
    zone: tuple[int, int],
    search: int = 28,
    n_bands: int = 3,
) -> tuple[tuple[float, float, float, float], int] | None:
    """
    Fits a per-row LINEAR drift model (dx(y), dy(y)) for one answer zone,
    instead of estimate_column_offsets' single flat (dx, dy) for the whole
    ~25-question zone.

    A single flat offset is a genuine geometric mismatch when the residual
    warp isn't a pure translation but includes a small rotation/shear —
    verified on a real capture (debug-report/review-1786207952424): column D
    in zone 51-75 drifted linearly from +7px to +17px in x across 15 rows
    while columns A-C sat at a roughly constant (but under-corrected) -10px,
    -14px offset — a shape no single (dx, dy) can represent, however well
    it's estimated. Splitting the zone into row-bands and independently
    ring-correlating each (same technique as estimate_column_offsets, just
    at finer granularity) recovers that per-row trend directly — the same
    idea already used for roll-number row-pitch calibration a few hundred
    lines below in scanner.py (fit y(row) via lstsq from confidently-read
    anchors).

    Returns ((ax, bx, ay, by), n_bands_used) where dx(y) = ax + bx*y and
    dy(y) = ay + by*y (y in template pixel space) — or None if fewer than 2
    bands independently locked confidently, or the fitted slope extrapolates
    to an implausible drift across the zone (not enough evidence for a
    trend; caller should keep using the flat per-zone offset instead).
    """
    W, H = template_size(template)
    rad = bubble_radius_px(template)
    kernel = _make_ring_kernel(rad)
    q0, q1 = zone
    qnums = list(range(q0, q1 + 1))
    if len(qnums) < n_bands * 2:
        return None
    band_size = max(2, len(qnums) // n_bands)
    bands = [qnums[i : i + band_size] for i in range(0, len(qnums), band_size)]
    if len(bands) > n_bands and len(bands[-1]) < band_size // 2:
        bands[-2] = bands[-2] + bands[-1]
        bands = bands[:-1]

    by_q = {int(q.get('number') or 0): q for q in template.get('questions') or []}

    samples: list[tuple[float, float, float, float]] = []  # (mean_y, dx, dy, score)
    for band_qnums in bands:
        pts: list[tuple[int, int]] = []
        ys: list[int] = []
        for qn in band_qnums:
            q = by_q.get(qn)
            if not q:
                continue
            for opt in q.get('options') or []:
                x, y = px_from_norm(opt['x'], opt['y'], W, H)
                pts.append((x, y))
                ys.append(y)
        if len(pts) < 8:
            continue
        tx, ty, sc = _best_ring_translation(gray, pts, rad, search=search)
        origin = _mean_ring_score(gray, kernel, pts, 0, 0)
        if origin is None:
            origin = -1.0
        confident = (sc >= origin + 0.012 and (abs(tx) > 1 or abs(ty) > 1)) or (
            sc >= 0.02 and abs(tx) + abs(ty) <= 3
        )
        if not confident:
            continue
        samples.append((float(np.mean(ys)), float(tx), float(ty), float(sc)))

    # Require every band to individually clear a real correlation floor —
    # the acceptance gate above ("clear improvement over identity") is far
    # too permissive at these scores (0.05-0.08 range) to trust a 2-3-point
    # line fit; a genuinely weak-signal band can still pass it. Verified on
    # a real capture (debug-report/review-1786207952424, zone 51-75):
    # bands scored 0.08/0.05/0.05 with origins near 0 — technically
    # "confident" by the flat-offset threshold, but one of the three
    # (tx=+24) was a wrong lock next to two consistent ones (tx=-29,-20),
    # and without this floor the fitted line extrapolated a ~76px swing
    # across the zone versus the ~10-25px actually measured by hand — the
    # fix made results WORSE (63->59 answers) before this guard was added.
    strong = [(y, dx, dy) for (y, dx, dy, sc) in samples if sc >= 0.10]
    if len(strong) < 2:
        return None

    ys_arr = np.array([s[0] for s in strong])
    dxs = np.array([s[1] for s in strong])
    dys = np.array([s[2] for s in strong])
    bx, ax = np.polyfit(ys_arr, dxs, 1)
    by_slope, ay = np.polyfit(ys_arr, dys, 1)

    # Sanity bound: reject an implausible extrapolated slope (e.g. a noisy
    # fit through only 2-3 points) — cap at roughly what a genuinely warped
    # phone photo can plausibly produce across one answer zone's height.
    y_span = float(ys_arr.max() - ys_arr.min()) or 1.0
    if abs(bx) * y_span > 40 or abs(by_slope) * y_span > 40:
        return None

    # Consistency check: every band actually used must sit close to the
    # fitted line — a real linear trend explains all of them at once; an
    # outlier band forcing the slope shows up as a large residual here.
    predicted_dx = ax + bx * ys_arr
    predicted_dy = ay + by_slope * ys_arr
    if np.max(np.abs(dxs - predicted_dx)) > 8 or np.max(np.abs(dys - predicted_dy)) > 8:
        return None

    return (float(ax), float(bx), float(ay), float(by_slope)), len(strong)


def estimate_column_offsets(
    gray: np.ndarray,
    template: dict,
    search: int = 28,
    step: int = 2,
) -> tuple[dict[tuple[int, int], tuple[int, int]], tuple[int, int], int]:
    """
    Per-answer-column translation via empty printed-ring correlation.

    Soft phone warps leave residual drift that varies across the page — a
    single global (dx, dy) cannot put every column on its bubbles.
    Returns ({(q0, q1): (dx, dy), ...}, (global_dx, global_dy), n_zones).
    """
    del step
    W, H = template_size(template)
    rad = bubble_radius_px(template)

    by_col: dict[tuple[int, int], list[tuple[int, int]]] = {z: [] for z in ANSWER_COLUMNS}
    for q in template.get("questions") or []:
        qn = int(q.get("number") or 0)
        zone = next((z for z in ANSWER_COLUMNS if z[0] <= qn <= z[1]), None)
        if zone is None:
            continue
        for opt in q.get("options") or []:
            by_col[zone].append(px_from_norm(opt["x"], opt["y"], W, H))

    columns: dict[tuple[int, int], tuple[int, int]] = {}
    for zone, pts in by_col.items():
        if len(pts) < 12:
            continue
        tx, ty, sc = _best_ring_translation(gray, pts, rad, search=search)
        origin = _mean_ring_score(gray, _make_ring_kernel(rad), pts, 0, 0)
        if origin is None:
            origin = -1.0
        # Accept a clear improvement over identity, or a near-zero lock
        if sc >= origin + 0.012 and (abs(tx) > 1 or abs(ty) > 1):
            columns[zone] = (tx, ty)
        elif sc >= 0.02 and abs(tx) + abs(ty) <= 3:
            columns[zone] = (0, 0)

    if not columns:
        dx, dy, n = estimate_grid_offset(gray, template, search=min(search, 16), step=3)
        return {}, (dx, dy), n

    gdx = int(round(float(np.median([v[0] for v in columns.values()]))))
    gdy = int(round(float(np.median([v[1] for v in columns.values()]))))
    return columns, (gdx, gdy), len(columns)


def estimate_roll_column_offsets(
    gray: np.ndarray,
    template: dict,
    search: int = 15,
) -> dict[int, tuple[int, int]]:
    """
    Per-roll-column translation via empty printed-ring correlation — the
    same technique as estimate_column_offsets, one level deeper.

    A single roll-wide offset (even a confident one fit across all 100 roll
    bubbles) still averages away real per-column drift: individual columns
    of the dense 10x10 roll grid can each need a different local correction,
    which is exactly why a column can come back unmarked even when the
    roll-wide offset was fit with high confidence. Each column only has 10
    points (one per digit 0-9), so the acceptance bar is lower than the
    100-point answer-column case.

    search defaults far narrower than estimate_column_offsets: roll digit
    rows are only ~35px apart (vs. tens of px between answer questions), so
    a wide search here locks onto the *adjacent* digit's ring instead of the
    true one — caller must not raise this past roughly half the row pitch.

    Returns {position: (dx, dy), ...}; a position absent from the dict
    means it could not be estimated confidently (caller should fall back
    to the roll-wide offset for that position).
    """
    W, H = template_size(template)
    rad = bubble_radius_px(template)
    kernel = _make_ring_kernel(rad)

    columns: dict[int, tuple[int, int]] = {}
    for pos in template.get('rollNumber') or []:
        position = int(pos.get('position') or 0)
        pts = [px_from_norm(opt['x'], opt['y'], W, H) for opt in (pos.get('options') or [])]
        if len(pts) < 8:
            continue
        tx, ty, sc = _best_ring_translation(gray, pts, rad, search=search)
        origin = _mean_ring_score(gray, kernel, pts, 0, 0)
        if origin is None:
            origin = -1.0
        if sc >= origin + 0.012 and (abs(tx) > 1 or abs(ty) > 1):
            columns[position] = (tx, ty)
        elif sc >= 0.02 and abs(tx) + abs(ty) <= 3:
            columns[position] = (0, 0)

    return columns


def offset_for_question(
    columns: dict[tuple[int, int], tuple[int, int]],
    global_offset: tuple[int, int],
    qnum: int,
) -> tuple[int, int]:
    for (q0, q1), off in columns.items():
        if q0 <= qnum <= q1:
            return off
    return global_offset


def estimate_header_zone_offsets(
    gray: np.ndarray,
    template: dict,
    search: int = 24,
) -> dict[str, tuple[int, int, int]]:
    """
    Independent (dx, dy, n) offset per header zone: roll-number columns vs.
    program+test-name together.

    A single header-wide offset (averaging roll + program + test-name into
    one ring-translation search) hides real per-zone drift: on a soft phone
    warp the dense roll grid and the small program/test-name block can each
    need a different local correction, and averaging them can leave both
    wrong even though each individually has a confident, findable answer.
    This mirrors estimate_column_offsets' per-answer-column approach.

    Returns {'roll': (dx, dy, n), 'programTest': (dx, dy, n)}; a zone with
    n == 0 means it could not be estimated confidently — caller should treat
    that as (0, 0).
    """
    W, H = template_size(template)
    rad = bubble_radius_px(template)
    kernel = _make_ring_kernel(rad)

    roll_pts: list[tuple[int, int]] = []
    for pos in template.get('rollNumber') or []:
        for opt in pos.get('options') or []:
            roll_pts.append(px_from_norm(opt['x'], opt['y'], W, H))

    pt_pts: list[tuple[int, int]] = []
    for section in ('program', 'testName'):
        for p in template.get(section) or []:
            pt_pts.append(px_from_norm(p['x'], p['y'], W, H))

    def _zone(pts: list[tuple[int, int]]) -> tuple[int, int, int]:
        if not pts:
            return 0, 0, 0
        tx, ty, sc = _best_ring_translation(gray, pts, rad, search=search)
        origin = _mean_ring_score(gray, kernel, pts, 0, 0)
        if origin is None:
            origin = -1.0
        if sc >= origin + 0.01:
            return tx, ty, len(pts)

        # Pen-mark fallback — same narrow-search technique as the combined
        # estimator, just scoped to this zone's own points.
        offsets: list[tuple[int, int]] = []
        for cx, cy in pts:
            best = _best_offset_at(gray, cx, cy, rad, min(search, 12), 3)
            if best and _is_strong_pen(best[3], best[4], header=True):
                offsets.append((best[1], best[2]))
        if len(offsets) < max(3, len(pts) // 8):
            return 0, 0, len(offsets)
        dx = int(round(float(np.median([o[0] for o in offsets]))))
        dy = int(round(float(np.median([o[1] for o in offsets]))))
        return dx, dy, len(offsets)

    return {'roll': _zone(roll_pts), 'programTest': _zone(pt_pts)}


def estimate_header_offset(
    gray: np.ndarray,
    template: dict,
    search: int = 15,
    step: int = 3,
    prior: tuple[int, int] | None = None,
) -> tuple[int, int, int]:
    """
    Offset for roll / program / test-name band only.

    When `prior` is set (usually Q1-25 column offset), use it directly with a
    small residual refine — header drift after the same warp tracks the top
    answer column closely, and a full header grid-search is slow + noisy.
    """
    del step
    W, H = template_size(template)
    rad = bubble_radius_px(template)
    kernel = _make_ring_kernel(rad)
    pts: list[tuple[int, int]] = []

    for pos in template.get("rollNumber") or []:
        for opt in pos.get("options") or []:
            pts.append(px_from_norm(opt["x"], opt["y"], W, H))
    for section in ("program", "testName"):
        for p in template.get(section) or []:
            pts.append(px_from_norm(p["x"], p["y"], W, H))

    if not pts:
        return 0, 0, 0

    if prior is not None:
        # Trust the top answer-column offset for the header band. Empty-ring
        # refine around the header is noisy (handwritten digits, filled roll
        # bubbles) and often walks off the true grid into a false peak.
        return int(prior[0]), int(prior[1]), len(pts)

    tx, ty, sc = _best_ring_translation(gray, pts, rad, search=search)
    origin = _mean_ring_score(gray, kernel, pts, 0, 0) or -1.0
    if sc >= origin + 0.01:
        return tx, ty, len(pts)

    # Pen-mark fallback (narrow)
    offsets: list[tuple[int, int]] = []
    for cx, cy in pts[::2]:
        best = _best_offset_at(gray, cx, cy, rad, min(search, 12), 3)
        if best and _is_strong_pen(best[3], best[4], header=True):
            offsets.append((best[1], best[2]))

    if len(offsets) < 4:
        return 0, 0, len(offsets)

    dx = int(round(float(np.median([o[0] for o in offsets]))))
    dy = int(round(float(np.median([o[1] for o in offsets]))))
    return dx, dy, len(offsets)
