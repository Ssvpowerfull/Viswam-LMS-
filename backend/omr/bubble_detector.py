"""Bubble fill / darkness / local-contrast metrics from template coordinates."""

from __future__ import annotations

import cv2
import numpy as np
from functools import lru_cache

from .constants import BUBBLE_INK_VALUE, FALLBACK_ABS_THRESHOLD

# Local search — absorbs warp / fold drift without snapping onto printed labels.
# Local search off by default — wide search snapped onto printed digit labels.
# Re-enable cautiously after grid-offset calibration.
MICRO_SEARCH_STEP = 3
MICRO_SEARCH_RANGE = 0


def ink_emphasis_gray(bgr_or_gray: np.ndarray) -> np.ndarray:
    """
    Prefer a plane where blue/black pen is dark.

    Blue ballpoint is weak in plain grayscale under cool classroom light;
    the red channel keeps blue ink dark.
    """
    if bgr_or_gray.ndim == 2:
        return bgr_or_gray
    _b, _g, r = cv2.split(bgr_or_gray)
    gray = cv2.cvtColor(bgr_or_gray, cv2.COLOR_BGR2GRAY)
    return np.minimum(gray, r)


def ring_emphasis_gray(bgr_or_gray: np.ndarray) -> np.ndarray:
    """
    Plane for detecting the PRINTED pink/magenta bubble rings.

    Pink is bright in the red channel (so the ink plane erases the rings);
    the green channel keeps pink rings dark — and blue pen stays dark too.
    """
    if bgr_or_gray.ndim == 2:
        return bgr_or_gray
    _b, g, _r = cv2.split(bgr_or_gray)
    gray = cv2.cvtColor(bgr_or_gray, cv2.COLOR_BGR2GRAY)
    return np.minimum(gray, g)


def sample_bubble_pixels(gray: np.ndarray, cx: int, cy: int, radius_px: float):
    r = max(3, int(radius_px * 0.55))
    x0, x1 = max(0, cx - r), min(gray.shape[1], cx + r)
    y0, y1 = max(0, cy - r), min(gray.shape[0], cy + r)
    if x1 <= x0 or y1 <= y0:
        return None
    patch = gray[y0:y1, x0:x1]
    yy, xx = np.ogrid[: patch.shape[0], : patch.shape[1]]
    pcx, pcy = (x1 - x0) / 2.0, (y1 - y0) / 2.0
    mask = (xx - pcx) ** 2 + (yy - pcy) ** 2 <= r**2
    if not mask.any():
        return None
    return patch[mask].astype(np.float32)


def sample_ring_pixels(gray: np.ndarray, cx: int, cy: int, radius_px: float):
    """Annulus just outside the bubble interior — local paper background."""
    r_in = max(3, int(radius_px * 0.72))
    r_out = max(r_in + 2, int(radius_px * 1.35))
    x0, x1 = max(0, cx - r_out), min(gray.shape[1], cx + r_out)
    y0, y1 = max(0, cy - r_out), min(gray.shape[0], cy + r_out)
    if x1 <= x0 or y1 <= y0:
        return None
    patch = gray[y0:y1, x0:x1]
    yy, xx = np.ogrid[: patch.shape[0], : patch.shape[1]]
    pcx, pcy = (x1 - x0) / 2.0, (y1 - y0) / 2.0
    dist2 = (xx - pcx) ** 2 + (yy - pcy) ** 2
    ring = (dist2 >= r_in**2) & (dist2 <= r_out**2)
    if not ring.any():
        return None
    return patch[ring].astype(np.float32)


def bubble_fill_score(gray: np.ndarray, cx: int, cy: int, radius_px: float) -> float:
    pixels = sample_bubble_pixels(gray, cx, cy, radius_px)
    if pixels is None:
        return 0.0
    return float(np.mean(255.0 - pixels))


def core_darkness(gray: np.ndarray, cx: int, cy: int, radius_px: float) -> float:
    """Mean darkness of the darkest 20% of bubble pixels.

    Students often mark with a SMALL DOT instead of filling the bubble — the
    disk mean stays near paper, but the dot's core is pen-dark. A dot and a
    full fill both score high here; clean paper scores low.
    """
    pixels = sample_bubble_pixels(gray, cx, cy, radius_px)
    if pixels is None or pixels.size < 8:
        return 0.0
    k = max(3, int(pixels.size * 0.20))
    darkest = np.partition(pixels, k)[:k]
    return float(np.mean(255.0 - darkest))


def _metrics_at(gray: np.ndarray, cx: int, cy: int, radius_px: float) -> tuple[float, float, float]:
    pixels = sample_bubble_pixels(gray, cx, cy, radius_px)
    if pixels is None:
        return 0.0, 0.0, 0.0
    darkness = float(np.mean(255.0 - pixels))
    interior_mean = float(np.mean(pixels))

    ring = sample_ring_pixels(gray, cx, cy, radius_px)
    if ring is None or ring.size == 0:
        fill_ratio = float(np.mean(pixels < BUBBLE_INK_VALUE))
        local_contrast = float(np.clip(darkness / 180.0, 0.0, 1.0))
    else:
        ring_mean = float(np.mean(ring))
        ring_std = float(np.std(ring))
        # Ring-relative fill.  A fixed 28-level gap missed legitimate pencil /
        # light-ballpoint fills in moderately dark phone photos: after camera
        # compression those marks can be only 15–25 levels below their own local
        # paper.  Derive the gap from local brightness/noise instead.  The area
        # gates in confidence.py and bubble_shape.py still prevent a tiny dark
        # dot from becoming an answer.
        required_delta = float(np.clip(0.09 * ring_mean + 0.35 * ring_std, 14.0, 30.0))
        ink_cut = ring_mean - required_delta
        fill_ratio = float(np.mean(pixels < ink_cut))
        delta = ring_mean - interior_mean
        local_contrast = float(np.clip(delta / 90.0, 0.0, 1.0))

    return fill_ratio, darkness, local_contrast


@lru_cache(maxsize=64)
def _sampling_offsets(radius_px: float):
    """Cache geometry only. No image pixels or student data are cached."""
    r = max(3, int(radius_px * 0.55))
    r_in = max(3, int(radius_px * 0.72))
    r_out = max(r_in + 2, int(radius_px * 1.35))
    yy, xx = np.mgrid[-r:r, -r:r]
    disk = xx**2 + yy**2 <= r**2
    ry, rx = np.mgrid[-r_out:r_out, -r_out:r_out]
    dist = rx**2 + ry**2
    ring = (dist >= r_in**2) & (dist <= r_out**2)
    return yy[disk], xx[disk], ry[ring], rx[ring], r_out


def metrics_batch(gray: np.ndarray, centers, radius_px: float):
    """Exact _metrics_at sampling for a small batch of interior points.

    Header searches previously rebuilt disks and annuli for every offset.
    Evaluate the same pixels together; preserve point order and scalar edge
    clipping. The caller's score thresholds and sequential selection remain
    unchanged. Float64 arithmetic matches the scalar Python thresholds.
    """
    if not centers:
        return []
    points = np.asarray(centers, dtype=np.intp)
    dy, dx, ry, rx, extent = _sampling_offsets(float(radius_px))
    h, w = gray.shape[:2]
    safe = ((points[:, 0] >= extent) & (points[:, 0] + extent <= w)
            & (points[:, 1] >= extent) & (points[:, 1] + extent <= h))
    result = [None] * len(centers)
    indices = np.flatnonzero(safe)
    if indices.size:
        x, y = points[indices, 0, None], points[indices, 1, None]
        pixels = gray[y + dy, x + dx].astype(np.float32)
        ring = gray[y + ry, x + rx].astype(np.float32)
        darkness = np.mean(255.0 - pixels, axis=1).astype(np.float64)
        interior_mean = np.mean(pixels, axis=1).astype(np.float64)
        ring_mean = np.mean(ring, axis=1).astype(np.float64)
        ring_std = np.std(ring, axis=1).astype(np.float64)
        delta = np.clip(0.09 * ring_mean + 0.35 * ring_std, 14.0, 30.0)
        fill = np.mean(pixels < (ring_mean - delta)[:, None], axis=1)
        contrast = np.clip((ring_mean - interior_mean) / 90.0, 0.0, 1.0)
        for index, fr, dark, lc in zip(indices, fill, darkness, contrast):
            result[int(index)] = (float(fr), float(dark), float(lc))
    for index in np.flatnonzero(~safe):
        x, y = points[index]
        result[int(index)] = _metrics_at(gray, int(x), int(y), radius_px)
    return result


def bubble_area_coverage(gray: np.ndarray, cx: int, cy: int, radius_px: float) -> float:
    """Fraction of the WHOLE bubble interior (inside the printed ring) that is
    inked, 0..1.

    `fill_ratio` from `_metrics_at` only samples the inner 55% of the radius
    (~30% of the bubble area) so that registration drift never clips a real
    fill. The flip side is that a centre dot covering half the bubble's
    diameter reads as a ~50% "fill" there and gets accepted as an answer.
    This metric measures ink over the full interior disk instead, using the
    same ring-relative ink cut as `_metrics_at`, so a proper pen fill scores
    ~0.7-1.0 while a dot / tick / stray speck stays well under 0.4.
    """
    r = max(4, int(radius_px * 0.82))
    x0, x1 = max(0, cx - r), min(gray.shape[1], cx + r)
    y0, y1 = max(0, cy - r), min(gray.shape[0], cy + r)
    if x1 <= x0 or y1 <= y0:
        return 0.0
    patch = gray[y0:y1, x0:x1]
    yy, xx = np.ogrid[: patch.shape[0], : patch.shape[1]]
    pcx, pcy = (x1 - x0) / 2.0, (y1 - y0) / 2.0
    mask = (xx - pcx) ** 2 + (yy - pcy) ** 2 <= r**2
    if not mask.any():
        return 0.0
    pixels = patch[mask].astype(np.float32)

    ring = sample_ring_pixels(gray, cx, cy, radius_px)
    if ring is None or ring.size == 0:
        return float(np.mean(pixels < BUBBLE_INK_VALUE))
    ring_mean = float(np.mean(ring))
    ring_std = float(np.std(ring))
    required_delta = float(np.clip(0.09 * ring_mean + 0.35 * ring_std, 14.0, 30.0))
    ink_cut = ring_mean - required_delta
    return float(np.mean(pixels < ink_cut))


def bubble_metrics(
    gray: np.ndarray, cx: int, cy: int, radius_px: float, search: int | None = None
) -> tuple[float, float, float]:
    """
    Returns (fill_ratio 0..1, darkness 0..255, local_contrast 0..1).

    Tries a small neighborhood around the template point and keeps the sample
    with the strongest mark evidence (handles off-center ink: students often
    fill slightly outside the printed ring).

    Only safe with a small `search` span when the center is already anchored to
    the printed ring (ring alignment) — a wide unanchored search snaps onto
    printed digit labels. Guards below only accept pen-like offsets.
    """
    def _score(fill_ratio: float, darkness: float, local_contrast: float) -> float:
        return darkness * (0.45 + 0.55 * local_contrast) + fill_ratio * 40.0

    center = _metrics_at(gray, cx, cy, radius_px)
    best = center
    best_score = _score(*center)
    step = MICRO_SEARCH_STEP if search is None else 2
    span = MICRO_SEARCH_RANGE if search is None else int(search)
    for dy in range(-span, span + 1, step):
        for dx in range(-span, span + 1, step):
            if dx == 0 and dy == 0:
                continue
            fill_ratio, darkness, local_contrast = _metrics_at(
                gray, cx + dx, cy + dy, radius_px
            )
            score = _score(fill_ratio, darkness, local_contrast)
            if score < best_score + 18.0:
                continue
            # Empty bubble → only accept a real pen mark, not printed glyphs
            if center[2] < 0.12 and local_contrast < 0.42:
                continue
            if score > best_score:
                best_score = score
                best = (fill_ratio, darkness, local_contrast)
    return best


def build_darkness_map(gray: np.ndarray, radius_px: float) -> np.ndarray:
    """Mean interior darkness at every pixel (disk ≈ box blur), computed once
    per image so per-bubble ink search is two lookups instead of 81 samples."""
    k = max(3, 2 * max(3, int(radius_px * 0.55)) + 1)
    return 255.0 - cv2.blur(gray, (k, k)).astype(np.float32)


def bubble_metrics_fast_located(
    gray: np.ndarray,
    dark_map: np.ndarray,
    cx: int,
    cy: int,
    radius_px: float,
    search: int,
) -> tuple[float, float, float, int, int]:
    """
    bubble_metrics_fast() plus the point the returned metrics were sampled at.

    Downstream shape validation must judge the SAME pixels the intensity path
    scored. Sampling the ink at (bx, by) but shape-checking the un-searched
    template point makes registration drift look like a malformed mark, and a
    perfectly filled bubble gets thrown away for being "off center" — which is
    what the ink search had already corrected for.
    """
    center = _metrics_at(gray, cx, cy, radius_px)
    if search <= 0:
        return (*center, cx, cy)
    h, w = dark_map.shape[:2]
    if not (0 <= cx < w and 0 <= cy < h):
        return (*center, cx, cy)
    x0, x1 = max(0, cx - search), min(w, cx + search + 1)
    y0, y1 = max(0, cy - search), min(h, cy + search + 1)
    win = dark_map[y0:y1, x0:x1]
    if win.size == 0:
        return (*center, cx, cy)
    iy, ix = np.unravel_index(int(np.argmax(win)), win.shape)
    bx, by = x0 + int(ix), y0 + int(iy)
    if (bx, by) == (cx, cy):
        return (*center, cx, cy)
    # No meaningful ink gain at the offset → stay on the ring center
    if float(win[iy, ix]) < float(dark_map[cy, cx]) + 12.0:
        return (*center, cx, cy)
    cand = _metrics_at(gray, bx, by, radius_px)

    def _score(fill_ratio: float, darkness: float, local_contrast: float) -> float:
        return darkness * (0.45 + 0.55 * local_contrast) + fill_ratio * 40.0

    if _score(*cand) < _score(*center) + 18.0:
        return (*center, cx, cy)
    # Empty bubble → only accept a real pen mark, not printed glyphs
    if center[2] < 0.12 and cand[2] < 0.42:
        return (*center, cx, cy)
    return (*cand, bx, by)


def bubble_metrics_fast(
    gray: np.ndarray,
    dark_map: np.ndarray,
    cx: int,
    cy: int,
    radius_px: float,
    search: int,
) -> tuple[float, float, float]:
    """
    Same contract and guards as bubble_metrics(search=...), but finds the best
    ink offset via the precomputed darkness map, then evaluates full metrics at
    just the center and the single best candidate.
    """
    fill_ratio, darkness, local_contrast, _bx, _by = bubble_metrics_fast_located(
        gray, dark_map, cx, cy, radius_px, search
    )
    return fill_ratio, darkness, local_contrast


def classify_bubble(
    fill_ratio: float,
    darkness: float,
    darkness_threshold: float,
    conf: float,
    local_contrast: float = 0.0,
) -> str:
    # Require real area coverage — a dark tick/dot can raise darkness/conf
    # without filling the bubble. Those must stay partial/empty, not 'filled'.
    if conf >= 0.55 and fill_ratio >= 0.30 and (fill_ratio >= 0.35 or local_contrast >= 0.28):
        return 'filled'
    if fill_ratio >= 0.18 and darkness < darkness_threshold * 0.7 and local_contrast < 0.20:
        return 'erased'
    if fill_ratio >= 0.12 or conf >= 0.28 or local_contrast >= 0.28:
        return 'partial'
    return 'empty'


def header_mark_score(fill_ratio: float, darkness: float, local_contrast: float) -> float:
    """Coverage-gated score for roll/program/test bubbles.

    Darkness alone cannot distinguish a filled bubble from a tiny center dot.
    Require distributed ink, with a narrower allowance for a faint but broad
    mark that remains clearly darker than its local paper.
    """
    distributed = fill_ratio >= 0.22
    faint_but_broad = fill_ratio >= 0.16 and local_contrast >= 0.32
    if not (distributed or faint_but_broad):
        return 0.0
    coverage_weight = float(np.clip(fill_ratio / 0.42, 0.55, 1.0))
    return float(darkness * (0.55 + 0.45 * local_contrast) * coverage_weight)


def compute_global_threshold(all_scores: list[float]) -> float:
    if len(all_scores) < 10:
        return FALLBACK_ABS_THRESHOLD
    arr = np.array(all_scores, dtype=np.float32)
    lo, hi = float(arr.min()), float(arr.max())
    if hi - lo < 5:
        return FALLBACK_ABS_THRESHOLD
    scaled = np.clip((arr - lo) / (hi - lo) * 255, 0, 255).astype(np.uint8)
    otsu_val, _ = cv2.threshold(scaled, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    threshold = lo + (otsu_val / 255.0) * (hi - lo)
    # Keep threshold high enough that shaded empty bubbles don't all fire
    return max(threshold, FALLBACK_ABS_THRESHOLD * 0.85)


def px_from_norm(norm_x: float, norm_y: float, width: int, height: int) -> tuple[int, int]:
    return int(round(norm_x * width)), int(round(norm_y * height))
