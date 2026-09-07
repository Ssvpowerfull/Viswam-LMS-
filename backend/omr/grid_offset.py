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

    ring_score = _ring_score_lookup(gray, kernel, pts, search + 6)
    origin = ring_score(0, 0)
    if origin is None:
        origin = -1.0

    def _score_at(tx: int, ty: int) -> float | None:
        sc = ring_score(tx, ty)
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
    raw = ring_score(best[1], best[2])
    return best[1], best[2], float(raw if raw is not None else best[0])


def _ring_score_lookup(gray, kernel, points, padding):
    """Compute ring correlation once for the searched region, not thousands
    of overlapping single-position OpenCV calls. Keep the original exclusions,
    point order, minimum evidence and translation search unchanged.
    """
    half = kernel.shape[0] // 2
    xs, ys = np.asarray(points, dtype=np.intp).T
    h, w = gray.shape[:2]
    x0 = max(0, int(xs.min()) - padding - half)
    y0 = max(0, int(ys.min()) - padding - half)
    x1 = min(w, int(xs.max()) + padding + half + 1)
    y1 = min(h, int(ys.max()) + padding + half + 1)
    crop = gray[y0:y1, x0:x1]
    if crop.shape[0] < kernel.shape[0] or crop.shape[1] < kernel.shape[1]:
        return lambda tx, ty: _mean_ring_score(gray, kernel, points, tx, ty)
    response = cv2.matchTemplate(crop, kernel, cv2.TM_CCOEFF_NORMED)
    cr = max(3, half // 3)
    size = 2 * cr + 1
    means = cv2.boxFilter(crop, cv2.CV_64F, (size, size), normalize=False) / (size * size)
    def score(tx, ty):
        x, y = xs + tx - x0, ys + ty - y0
        rx, ry = x - half, y - half
        inside = (rx >= 0) & (ry >= 0) & (rx < response.shape[1]) & (ry < response.shape[0])
        x, y, rx, ry = x[inside], y[inside], rx[inside], ry[inside]
        unfilled = means[y, x] >= 130.0
        if int(unfilled.sum()) < max(6, len(points) // 4):
            return None
        return float(response[ry[unfilled], rx[unfilled]].mean(dtype=np.float64))
    return score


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


def _ring_response_map(gray: np.ndarray, kernel: np.ndarray) -> np.ndarray:
    """Ring-template correlation at every pixel, indexed by ring CENTRE.

    One matchTemplate call replaces the per-point loop in _mean_ring_score, so
    scoring a candidate translation becomes an array gather. That is what makes
    a full two-dimensional search over a whole row pitch affordable.
    """
    resp = cv2.matchTemplate(gray, kernel, cv2.TM_CCOEFF_NORMED)
    half = kernel.shape[0] // 2
    full = np.full(gray.shape[:2], -2.0, np.float32)
    full[half : half + resp.shape[0], half : half + resp.shape[1]] = resp
    return full


def _score_translation(
    resp: np.ndarray,
    centre_mean: np.ndarray,
    xs: np.ndarray,
    ys: np.ndarray,
    tx: int,
    ty: int,
    min_points: int,
) -> float | None:
    """Mean ring response over `points + (tx, ty)`, skipping out-of-frame
    points and ink-filled centres — same exclusions as _mean_ring_score."""
    h, w = resp.shape
    x = xs + tx
    y = ys + ty
    inb = (x >= 0) & (y >= 0) & (x < w) & (y < h)
    if not inb.any():
        return None
    x, y = x[inb], y[inb]
    vals = resp[y, x]
    # Student ink is not geometry — a filled bubble hides the ring it sits in.
    keep = (vals > -2.0) & (centre_mean[y, x] >= 130.0)
    if int(keep.sum()) < min_points:
        return None
    return float(vals[keep].mean())


def _anchored_ring_translation(
    resp: np.ndarray,
    centre_mean: np.ndarray,
    inside: np.ndarray,
    guard: np.ndarray,
    search_x: int,
    search_y: int,
    guard_weight: float = 1.0,
) -> tuple[int, int, float, float] | None:
    """
    Best translation lining a question column up with its printed rings,
    anchored against the periodicity of the grid itself.

    A column of rings repeats every row pitch, so plain ring correlation has
    near-equal peaks a whole row apart and happily locks onto the wrong one —
    which reads every answer off the neighbouring question. `guard` holds the
    rows just outside the printed block: those must come back EMPTY. A shift
    by one row slides real rings under the guard and is rejected, leaving only
    the alignment that also respects where the block begins and ends.

    `guard` is a LIST of rows, scored one at a time and combined with max(),
    never pooled into one mean. That distinction is the whole mechanism: when
    the grid sits one row over, exactly ONE guard row lands on real rings and
    the others stay on blank paper, so a pooled mean divides the evidence by the
    number of guard rows and buries it (measured: 0.145 at a genuine one-row
    alias versus 0.102 at the correct placement — indistinguishable), while the
    max reports that row's own ~0.5 against ~0.05 when correctly aligned.

    Returns (dx, dy, inside_score, guard_score, guard_measured), or None.
    A guard that could not be measured (the rows outside the block fall off the
    image, or are covered by other printed matter) is reported as such rather
    than scored zero — an unmeasured guard is no evidence of alignment, and the
    caller must not let a row-sized shift through on the strength of it.
    """
    inside_x, inside_y = inside[:, 0], inside[:, 1]
    guard_rows = [np.asarray(row, dtype=np.int32) for row in (guard or []) if len(row)]
    min_inside = max(6, len(inside) // 4)

    def objective(tx: int, ty: int):
        score = _score_translation(resp, centre_mean, inside_x, inside_y, tx, ty, min_inside)
        if score is None:
            return None
        worst = None
        for row in guard_rows:
            g = _score_translation(
                resp, centre_mean, row[:, 0], row[:, 1], tx, ty, max(4, len(row) // 2)
            )
            if g is not None and (worst is None or g > worst):
                worst = g
        if worst is None:
            return score, score, 0.0, False
        return score - guard_weight * max(0.0, worst), score, worst, True

    best = None
    for step, span_x, span_y, cx, cy in (
        (4, search_x, search_y, 0, 0),
        (2, 5, 5, None, None),
        (1, 2, 2, None, None),
    ):
        ox, oy = (cx, cy) if cx is not None else (best[1], best[2])  # type: ignore[index]
        for ty in range(oy - span_y, oy + span_y + 1, step):
            for tx in range(ox - span_x, ox + span_x + 1, step):
                scored = objective(tx, ty)
                if scored is None:
                    continue
                if best is None or scored[0] > best[0]:
                    best = (scored[0], tx, ty, scored[1], scored[2], scored[3])
        if best is None:
            return None
    return int(best[1]), int(best[2]), float(best[3]), float(best[4]), bool(best[5])


def _score_at_points(
    resp: np.ndarray,
    centre_mean: np.ndarray,
    xs: np.ndarray,
    ys: np.ndarray,
    min_points: int,
) -> float | None:
    """Mean ring response at arbitrary (not translation-locked) positions."""
    x = np.rint(xs).astype(np.int32).ravel()
    y = np.rint(ys).astype(np.int32).ravel()
    h, w = resp.shape
    inb = (x >= 0) & (y >= 0) & (x < w) & (y < h)
    if not inb.any():
        return None
    x, y = x[inb], y[inb]
    vals = resp[y, x]
    # Student ink is not geometry — a filled bubble hides the ring it sits in.
    keep = (vals > -2.0) & (centre_mean[y, x] >= 130.0)
    if int(keep.sum()) < min_points:
        return None
    return float(vals[keep].mean())


def ring_fit_score(
    gray: np.ndarray, points, radius_px: float
) -> float | None:
    """
    How well a set of placed bubble centres lands on printed rings.

    The common yardstick for comparing two candidate placements of the same
    block — a rigid shift against a refitted lattice, say — so the choice
    between them is decided by measurement rather than by which strategy ran
    last. Returns None when too few points can be judged.
    """
    pts = np.asarray(points, dtype=np.float64)
    if pts.ndim != 2 or len(pts) < 8:
        return None
    kernel = _make_ring_kernel(radius_px)
    resp = _ring_response_map(gray, kernel)
    cr = max(3, (kernel.shape[0] // 2) // 3)
    centre_mean = cv2.blur(gray.astype(np.float32), (2 * cr + 1, 2 * cr + 1))
    return _score_at_points(resp, centre_mean, pts[:, 0], pts[:, 1], max(6, len(pts) // 4))


def fit_block_lattice(
    gray: np.ndarray,
    grid: np.ndarray,
    radius_px: float,
    *,
    pitch_tol: float = 0.30,
    guard_weight: float = 1.0,
    min_score: float = 0.15,
) -> tuple[np.ndarray, dict] | None:
    """
    Fit a bubble block's ORIGIN AND PITCH to its printed rings, per axis.

    A translation-only correction assumes the block on the paper is the same
    size as the block in the template. When it is not — the page transform can
    be a good fit over the answer grid and still get the header's scale wrong —
    no translation can rescue it: measured on a real capture, the ten fitted
    roll rows spanned only about eight printed ones, so the last two digits were
    never sampled at all and six correctly shaded columns read as blank.

    Solving pitch alongside origin also removes the ambiguity that a pure
    translation search cannot escape. Shifting a rigid comb by one tooth lands
    on rings again and scores just as well; stretching it does not, because the
    guard positions one pitch outside the block are part of the objective and a
    wrong pitch drags a real ring row under them.

    `grid` is (n_rows, n_cols, 2) currently-placed centres. Each point's offset
    from its own row/column mean is preserved, so page tilt and shear survive —
    only the lattice's origin and spacing are re-estimated.

    Returns (fitted grid, diagnostics), or None if no confident fit.
    """
    if grid.ndim != 3 or grid.shape[2] != 2 or grid.shape[0] < 4 or grid.shape[1] < 3:
        return None
    n_rows, n_cols = grid.shape[0], grid.shape[1]

    kernel = _make_ring_kernel(radius_px)
    resp = _ring_response_map(gray, kernel)
    cr = max(3, (kernel.shape[0] // 2) // 3)
    centre_mean = cv2.blur(gray.astype(np.float32), (2 * cr + 1, 2 * cr + 1))
    min_points = max(6, (n_rows * n_cols) // 4)
    min_guard = max(3, min(n_rows, n_cols) // 2)

    xs0 = grid[:, :, 0].astype(np.float64)
    ys0 = grid[:, :, 1].astype(np.float64)
    row_y = ys0.mean(axis=1)
    col_x = xs0.mean(axis=0)
    dev_y = ys0 - row_y[:, None]
    dev_x = xs0 - col_x[None, :]
    py0 = float(np.median(np.diff(row_y))) if n_rows > 1 else 0.0
    px0 = float(np.median(np.diff(col_x))) if n_cols > 1 else 0.0
    if py0 <= 2 or px0 <= 2:
        return None

    rows_idx = np.arange(n_rows, dtype=np.float64)
    cols_idx = np.arange(n_cols, dtype=np.float64)
    start_score = _score_at_points(resp, centre_mean, xs0, ys0, min_points)

    def axis_fit(origin0, pitch0, index, dev_along, other, dev_other, along_rows, window):
        """Search (origin, pitch) for one axis; `other` holds the fixed axis.

        `window` is (shift_centre, shift_span, shift_step, scale_centre,
        scale_span, scale_step) so the fine pass refines around the coarse
        winner instead of re-sweeping the whole range at finer resolution.
        """
        sc0, sspan, sstep, k0, kspan, kstep = window
        best = None
        shifts = np.arange(sc0 - sspan, sc0 + sspan + 1e-9, sstep)
        scales = np.arange(k0 - kspan, k0 + kspan + 1e-9, kstep)
        for scale in scales:
            pitch = pitch0 * scale
            for shift in shifts:
                line = origin0 + shift + index * pitch
                if along_rows:
                    ys = line[:, None] + dev_along
                    xs = other[None, :] + dev_other
                    g_xs = other[None, :] + dev_other[:1, :]
                else:
                    xs = line[None, :] + dev_along
                    ys = other[:, None] + dev_other
                    g_ys = other[:, None] + dev_other[:, :1]
                score = _score_at_points(resp, centre_mean, xs, ys, min_points)
                if score is None:
                    continue
                worst = None
                for g in (line[0] - pitch, line[-1] + pitch):
                    if along_rows:
                        gs = _score_at_points(
                            resp, centre_mean, g_xs, np.full_like(g_xs, g), min_guard
                        )
                    else:
                        gs = _score_at_points(
                            resp, centre_mean, np.full_like(g_ys, g), g_ys, min_guard
                        )
                    if gs is not None and (worst is None or gs > worst):
                        worst = gs
                obj = score - guard_weight * max(0.0, worst or 0.0)
                if best is None or obj > best[0]:
                    best = (obj, float(shift), float(scale), score)
        return best

    # Rows first (the axis that actually goes wrong), then columns with the rows
    # already moved under them. Coarse sweep, then a refinement around its
    # winner — the fine step must not re-sweep the full range, which costs
    # roughly ten times as much for the same answer.
    y_shift, y_scale = 0.0, 1.0
    x_shift, x_scale = 0.0, 1.0
    diag = {}
    for wide in (True, False):
        if wide:
            y_win = (0.0, 1.15 * py0, 4.0, 1.0, pitch_tol, 0.03)
            x_win = (0.0, 1.15 * px0, 4.0, 1.0, pitch_tol, 0.03)
        else:
            y_win = (y_shift, 4.0, 1.0, y_scale, 0.03, 0.01)
            x_win = (x_shift, 4.0, 1.0, x_scale, 0.03, 0.01)

        fit_y = axis_fit(
            row_y[0], py0, rows_idx, dev_y,
            col_x[0] + x_shift + cols_idx * (px0 * x_scale), dev_x, True, y_win,
        )
        if fit_y is None:
            return None
        _obj, y_shift, y_scale, y_score = fit_y
        fit_x = axis_fit(
            col_x[0], px0, cols_idx, dev_x,
            row_y[0] + y_shift + rows_idx * (py0 * y_scale), dev_y, False, x_win,
        )
        if fit_x is None:
            return None
        _obj, x_shift, x_scale, x_score = fit_x
        diag = {
            'startScore': round(start_score, 4) if start_score is not None else None,
            'rowScore': round(y_score, 4), 'colScore': round(x_score, 4),
            'rowPitch': round(py0 * y_scale, 2), 'colPitch': round(px0 * x_scale, 2),
            'rowPitchWas': round(py0, 2), 'colPitchWas': round(px0, 2),
            'dy': round(y_shift, 1), 'dx': round(x_shift, 1),
        }

    y_org, y_pitch = row_y[0] + y_shift, py0 * y_scale
    x_org, x_pitch = col_x[0] + x_shift, px0 * x_scale

    if min(diag['rowScore'], diag['colScore']) < min_score:
        return None
    fitted = np.empty_like(grid, dtype=np.int32)
    fitted[:, :, 1] = np.rint((y_org + rows_idx * y_pitch)[:, None] + dev_y)
    fitted[:, :, 0] = np.rint((x_org + cols_idx * x_pitch)[None, :] + dev_x)
    return fitted, diag


def calibrate_ring_radius(
    gray: np.ndarray,
    points: list[tuple[int, int]] | np.ndarray,
    candidates: list[float],
    search: int = 20,
) -> tuple[float, float]:
    """
    Pick the ring-kernel radius that actually matches the printed rings here.

    The sheet has bubble grids at two different scales — the answer grid's cells
    are ~56px tall, the roll grid's ~35px — so a single radius taken from one
    cannot describe the other. Correlating the roll block with the answer
    grid's 13px ring scores a flat ~0.17 at every translation, which reads as
    "no lock anywhere" and silently disables every ring-based correction; at the
    right radius the same block locks at ~0.5. Measure rather than assume: the
    printed artwork is the authority on its own geometry.

    Returns (radius, best_score).
    """
    pts = np.asarray(points, dtype=np.int32)
    if len(pts) < 8 or not candidates:
        return float(candidates[0]) if candidates else 0.0, -1.0

    # Work on a crop around the block — this runs one full correlation per
    # candidate radius, and the block is a small corner of the page.
    pad = int(max(candidates) * 3 + search + 8)
    x0 = max(0, int(pts[:, 0].min()) - pad)
    y0 = max(0, int(pts[:, 1].min()) - pad)
    x1 = min(gray.shape[1], int(pts[:, 0].max()) + pad)
    y1 = min(gray.shape[0], int(pts[:, 1].max()) + pad)
    if x1 - x0 < 16 or y1 - y0 < 16:
        return float(candidates[0]), -1.0
    crop = gray[y0:y1, x0:x1]
    local = pts - np.array([x0, y0], np.int32)
    min_points = max(6, len(local) // 4)

    best = (float(candidates[0]), -1.0)
    for radius in candidates:
        kernel = _make_ring_kernel(radius)
        if kernel.shape[0] >= min(crop.shape[:2]):
            continue
        resp = _ring_response_map(crop, kernel)
        cr = max(3, (kernel.shape[0] // 2) // 3)
        centre_mean = cv2.blur(crop.astype(np.float32), (2 * cr + 1, 2 * cr + 1))
        for ty in range(-search, search + 1, 4):
            for tx in range(-search, search + 1, 4):
                score = _score_translation(
                    resp, centre_mean, local[:, 0], local[:, 1], tx, ty, min_points
                )
                if score is not None and score > best[1]:
                    best = (float(radius), float(score))
    return best


# Gap (in row pitches) between the last roll row and the table's bottom rule
# past which the block is a whole row too high rather than merely drifted.
ROLL_BOTTOM_RULE_MIN_GAP = 1.25


def roll_bottom_rule_rows(
    gray: np.ndarray,
    xs: np.ndarray,
    ys: np.ndarray,
    row_pitch: float,
    max_rows: int = 2,
) -> tuple[int, float | None]:
    """Whole rows the roll block must move DOWN, read off the table's bottom rule.

    Ring correlation cannot tell a 10x10 grid of identical rings from the same
    grid one row over — both sit squarely on rings — and the guard rows meant to
    break that tie are the first thing lost on a hard photo. The printed table
    is not periodic, though: it has exactly one bottom border, and on a correct
    placement the last row of bubbles sits about half a row pitch above it.

    Measured across the labelled set, that gap is 0.03-0.55 pitches on every
    correctly placed sheet and 1.38 on the one whose block sat a row high --
    the extra row of table left underneath is the misplacement, stated directly
    by the artwork rather than inferred from a correlation peak.

    Returns (rows_to_move_down, measured_gap). The move is 0 unless the gap is
    unambiguous, since inventing a row here files the paper under a roll number
    belonging to a different student.
    """
    if row_pitch <= 1 or len(xs) < 10:
        return 0, None
    x_lo, x_hi = int(np.min(xs)), int(np.max(xs))
    y_hi = int(np.max(ys))
    width = max(1, x_hi - x_lo)
    y0 = max(0, y_hi - int(round(row_pitch)))
    y1 = min(gray.shape[0], y_hi + int(round(row_pitch * (max_rows + 1.2))))
    x0 = max(0, x_lo - int(round(width * 0.02)))
    x1 = min(gray.shape[1], x_hi + int(round(width * 0.02)))
    if y1 - y0 < 8 or x1 - x0 < 40:
        return 0, None
    roi = gray[y0:y1, x0:x1]
    bw = cv2.adaptiveThreshold(
        roi, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY_INV, 25, 8
    )
    span = max(20, int((x1 - x0) * 0.6))
    horiz = cv2.morphologyEx(
        bw, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_RECT, (span, 1))
    )
    prof = horiz.sum(axis=1).astype(np.float64) / 255.0
    # A rule spanning most of the block's width, or nothing worth trusting.
    if prof.size == 0 or float(prof.max()) < span * 0.6:
        return 0, None
    gap = (int(np.argmax(prof)) + y0 - y_hi) / float(row_pitch)
    # Half a pitch is where the border belongs. Act only past the midpoint
    # between that and a full extra row (worst correct sheet measured 0.89,
    # the misplaced one 1.38), so neither side is decided by noise.
    if gap < ROLL_BOTTOM_RULE_MIN_GAP:
        return 0, gap
    return min(max_rows, int(round(gap - 0.5))), gap


def residual_column_offsets(
    gray: np.ndarray,
    zones: dict[tuple[int, int], dict],
    radius_px: float,
    min_gain: float = 0.05,
    min_score: float = 0.20,
    row_move_min_gain: float = 0.15,
) -> dict[tuple[int, int], tuple[int, int, float, float]]:
    """
    Leftover translation per answer column AFTER the page homography.

    estimate_column_offsets() measures against RAW template coordinates, so it
    only helps a zone the homography was abandoned for. This measures against
    the coordinates the homography actually produced, which is what the column
    is sampled at — a global fit can score well overall (healthy inlier count,
    low mean residual) and still sit a row off inside one column, and nothing
    downstream notices, because the test that triggers the existing rescue asks
    how MANY anchors a column had, not whether the result landed on the rings.

    A row of drift is the dangerous magnitude: the reader stops finding the
    student's mark and starts finding the neighbouring question's, so answers
    are not merely lost, they are confidently filed against the wrong question.

    `zones` maps each column to {'inside': [(x, y), ...] mapped option centres,
    'guard': [(x, y), ...] centres one and two row pitches outside the printed
    block}. Returns {zone: (dx, dy, corrected_score, mapped_score)} for the
    columns whose rings line up materially better after the shift.
    """
    kernel = _make_ring_kernel(radius_px)
    resp = _ring_response_map(gray, kernel)
    cr = max(3, (kernel.shape[0] // 2) // 3)
    centre_mean = cv2.blur(gray.astype(np.float32), (2 * cr + 1, 2 * cr + 1))

    usable = {}
    for zone, parts in zones.items():
        inside = np.asarray(parts.get('inside') or [], dtype=np.int32)
        row_pitch = float(parts.get('pitch') or 0.0)
        if len(inside) < 12 or row_pitch <= 0:
            continue
        usable[zone] = (
            inside,
            [np.asarray(row, dtype=np.int32) for row in (parts.get('guardRows') or []) if row],
            row_pitch,
            float(parts.get('optionPitch') or 0.0) or row_pitch,
            bool(parts.get('xAnchored')),
        )
    if not usable:
        return {}

    row_pitch = float(np.median([v[2] for v in usable.values()]))
    opt_pitch = float(np.median([v[3] for v in usable.values()]))
    # Only reach past a neighbouring column when guard columns outside the block
    # are there to say we have not landed on one.
    x_anchored = all(v[4] for v in usable.values())
    # Beyond ~a third of a pitch a shift stops being a correction and starts
    # being the neighbouring row or option, so this is the range in which no
    # alias can be reached. Horizontal search never leaves it: there is no
    # boundary evidence across a row worth trusting (the question numbers
    # printed beside option A are not blank paper).
    safe_dx = int(round(opt_pitch * 0.35))
    safe_dy = int(round(row_pitch * 0.35))
    reach_dx = int(round(opt_pitch * 1.15)) if x_anchored else safe_dx

    # Which row the grid belongs on is a property of the SHEET, not of one
    # column: the paper is rigid, so all four columns are off by the same
    # number of rows. Solving that once against every column's rings pools
    # four times the evidence and, unlike four independent searches, cannot
    # return an answer where one column sits a row apart from its neighbours.
    # (Measured: on a badly warped capture, three columns agreed on +37px and
    # the fourth independently locked onto -18px — a textbook alias, and the
    # 25 questions in that column were then all read off the wrong row.)
    pooled_inside = np.concatenate([v[0] for v in usable.values()])
    # Keep every zone's guard rows separate — see _anchored_ring_translation.
    pooled_guard = [row for v in usable.values() for row in v[1]]
    pooled_here = _score_translation(
        resp, centre_mean, pooled_inside[:, 0], pooled_inside[:, 1], 0, 0,
        max(6, len(pooled_inside) // 4),
    )

    def solve_base(reach_a_row: bool):
        found = _anchored_ring_translation(
            resp, centre_mean, pooled_inside,
            pooled_guard if reach_a_row else [],
            reach_dx if reach_a_row else safe_dx,
            int(round(row_pitch * 1.15)) if reach_a_row else safe_dy,
        )
        return (found[0], found[1], found) if found is not None else (0, 0, None)

    base_dx, base_dy, sheet = solve_base(True)
    if (abs(base_dy) > safe_dy or abs(base_dx) > safe_dx) and (
        # Moving the whole sheet a row is a drastic claim, so it has to be paid
        # for: the block boundary must have vouched for it, and the rings must
        # line up decisively better than they already did. A marginal gain here
        # is an alias, not a discovery.
        sheet is None
        or not sheet[4]
        or pooled_here is None
        or sheet[2] < pooled_here + row_move_min_gain
    ):
        base_dx, base_dy, sheet = solve_base(False)

    def corrections_for(base_dx: int, base_dy: int) -> dict:
        out: dict[tuple[int, int], tuple[int, int, float, float]] = {}
        offset = np.array([base_dx, base_dy], np.int32)
        for zone, (inside, guard, _rp, _op, _xa) in usable.items():
            here = _score_translation(
                resp, centre_mean, inside[:, 0], inside[:, 1], 0, 0, max(6, len(inside) // 4)
            )
            if here is None:
                # Cannot score where this column currently sits, so cannot show
                # that moving it is an improvement. Leave it alone.
                continue
            # Refine each column around the sheet-wide row, within the range
            # where only genuine local drift lives.
            found = _anchored_ring_translation(
                resp, centre_mean, inside + offset,
                [row + offset for row in guard], safe_dx, safe_dy,
            )
            if found is None:
                continue
            dx, dy, score = base_dx + found[0], base_dy + found[1], found[2]
            if (dx == 0 and dy == 0) or score < min_score or score < here + min_gain:
                continue
            out[zone] = (int(dx), int(dy), float(score), float(here))
        return out

    corrections = corrections_for(base_dx, base_dy)
    if (abs(base_dy) > safe_dy or abs(base_dx) > safe_dx) and len(corrections) * 2 < len(usable):
        # The columns did not corroborate the row-sized move. One column
        # sitting a row apart from its neighbours cannot happen on a rigid
        # sheet, so the shift was an alias that only one column happened to
        # accept. Redo without it.
        corrections = corrections_for(*solve_base(False)[:2])
    return corrections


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
