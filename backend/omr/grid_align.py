"""Ring-based grid alignment.

Aligns template sample points to the *printed* bubble rings (not pen marks),
so alignment works on blank sheets and corrects warp drift that varies across
the page (folds, soft corner locks, lens distortion).

Pipeline:
  1. For empty template bubbles, match a synthetic ring kernel in a small
     search window around the expected center.
  2. Fit a RANSAC homography template->measured over all confident matches.
  3. Keep a sparse residual field (inlier errors after homography) and apply
     it via inverse-distance weighting for local drift the homography misses.
"""

from __future__ import annotations

import cv2
import numpy as np

from .bubble_detector import px_from_norm
from .grid_offset import ANSWER_COLUMNS
from .template_loader import bubble_radius_px, template_size

# Match acceptance / fitting knobs
# The answer grid is deliberately repetitive. A permissive match can latch
# onto a filled bubble or table line and still yield a mathematically valid,
# but wrong, homography.
MIN_MATCH_SCORE = 0.42
MIN_ANCHORS_FOR_FIT = 25
RANSAC_REPROJ_PX = 5.0
RESIDUAL_NEIGHBORS = 8
RESIDUAL_CLIP_PX = 15.0


def _make_kernels(radius_px: float) -> list[np.ndarray]:
    """Synthetic appearance of an empty printed bubble ring.

    Filled disks are student data, not stable form geometry. Including them
    in alignment lets answers pull the grid toward an adjacent option.
    """
    r = max(6, int(round(radius_px)))
    size = 2 * r + 7
    c = size // 2
    ring = np.full((size, size), 255, np.uint8)
    cv2.circle(ring, (c, c), r, 40, 2, lineType=cv2.LINE_AA)
    ring = cv2.GaussianBlur(ring, (3, 3), 0)
    return [ring]


def _iter_bubble_points(template: dict, sections: tuple = ('hdr', 'q')):
    if 'hdr' in sections:
        for pos in template.get('rollNumber') or []:
            for opt in pos.get('options') or []:
                yield opt['x'], opt['y'], 'roll'
        for section in ('program', 'testName'):
            for p in template.get(section) or []:
                yield p['x'], p['y'], section
    if 'q' in sections:
        for q in template.get('questions') or []:
            qn = int(q.get('number') or 0)
            zone = next((f'q{a}-{b}' for a, b in ANSWER_COLUMNS if a <= qn <= b), 'question')
            for opt in q.get('options') or []:
                yield opt['x'], opt['y'], zone


def refine_answer_column(gray, predicted):
    """Fit printed rows independently of ink intensity. Reject incomplete grids."""
    points = np.asarray(predicted, dtype=float)
    if points.ndim != 3 or points.shape[1:] != (4, 2) or len(points) < 8:
        return None
    pitch = float(np.median(np.diff(points[:, :, 0], axis=1)))
    step = float(np.median(np.diff(points[:, :, 1], axis=0)))
    if pitch < 20 or not .75 * pitch < step < 1.3 * pitch:
        return None
    margin = int(pitch * 1.2)
    x, y = np.maximum(0, points.min(axis=(0, 1)).astype(int) - margin)
    right, bottom = points.max(axis=(0, 1)).astype(int) + margin
    roi = gray[y:bottom, x:right]
    if not roi.size:
        return None
    mask = cv2.adaptiveThreshold(roi, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                 cv2.THRESH_BINARY_INV, int(.75 * pitch) | 1, 5)
    contours, _ = cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    rings = []
    for contour in contours:
        left, top, w, h = cv2.boundingRect(contour)
        if .40 * pitch < min(w, h) and max(w, h) < .69 * pitch and abs(w-h) < .12 * pitch:
            rings.append((y + top + h/2, x + left + w/2))
    # Inner and outer contours of a ring count as one. Require the entire
    # sequence, so a missing row cannot shift all subsequent answers.
    groups = []
    for cy, cx in sorted(rings):
        if not groups or cy - groups[-1][0][1] > .33 * step:
            groups.append([])
        groups[-1].append((cx, cy))
    rows = []
    for group in groups:
        centers = []
        for cx, cy in sorted(group):
            if not centers or cx - centers[-1][0] > .35 * pitch:
                centers.append((cx, cy))
        if len(centers) >= 2:
            rows.append(centers)
    if len(rows) != len(points):
        return None
    full = [i for i, row in enumerate(rows) if len(row) == 4 and
            np.all(np.abs(np.diff(np.asarray(row)[:, 0]) - pitch) < .18 * pitch)]
    if len(full) < .55 * len(rows) or full[0] > 2 or full[-1] < len(rows)-3:
        return None
    # A curved page can drift by half a bubble spacing near either end.
    basis = np.vander(np.linspace(-1, 1, len(rows)), 3)
    observed = np.asarray([rows[i] for i in full]).reshape(len(full), 8)
    fit = (basis @ np.linalg.lstsq(basis[full], observed, rcond=None)[0]).reshape(points.shape)
    if np.max(np.abs(fit - points)) > .85 * pitch:
        return None
    for row, expected in zip(rows, fit):
        distance = np.linalg.norm(np.asarray(row)[:, None] - expected, axis=2)
        if len(set(np.argmin(distance, axis=1)[distance.min(axis=1) < .16 * pitch])) < 2:
            return None
    if np.max(np.abs(fit - points)) < .20 * pitch:
        return None
    return np.rint(fit).astype(int).tolist()


def detect_ring_anchors(
    gray: np.ndarray,
    template: dict,
    search: int = 16,
    min_score: float | None = None,
    sections: tuple = ('hdr', 'q'),
) -> list[tuple[float, float, float, float, float, str]]:
    """Returns (template_x, template_y, measured_x, measured_y, score, zone) anchors."""
    score_floor = MIN_MATCH_SCORE if min_score is None else float(min_score)
    W, H = template_size(template)
    radius = bubble_radius_px(template)
    kernels = _make_kernels(radius)
    ksize = kernels[0].shape[0]
    half = ksize // 2
    margin = half + search
    anchors = []

    for nx, ny, zone in _iter_bubble_points(template, sections):
        cx, cy = px_from_norm(nx, ny, W, H)
        x0, y0 = cx - margin, cy - margin
        x1, y1 = cx + margin + 1, cy + margin + 1
        if x0 < 0 or y0 < 0 or x1 > gray.shape[1] or y1 > gray.shape[0]:
            continue
        window = gray[y0:y1, x0:x1]
        best_score, best_dx, best_dy = -1.0, 0, 0
        for kernel in kernels:
            res = cv2.matchTemplate(window, kernel, cv2.TM_CCOEFF_NORMED)
            _, max_val, _, max_loc = cv2.minMaxLoc(res)
            if max_val > best_score:
                best_score = float(max_val)
                best_dx = max_loc[0] + half - margin
                best_dy = max_loc[1] + half - margin
        # Reject search-boundary latches — on a repetitive bubble grid those are
        # almost always a neighboring ring, not the intended one.
        if abs(best_dx) >= search - 1 or abs(best_dy) >= search - 1:
            continue
        # Emptiness must be checked at the *matched* centre. Checking the
        # template centre rejects valid snaps away from a filled bubble and
        # accepts snaps that landed on ink elsewhere.
        mx = int(round(cx + best_dx))
        my = int(round(cy + best_dy))
        center_r = max(3, int(round(radius * 0.42)))
        if (
            my - center_r < 0
            or mx - center_r < 0
            or my + center_r >= gray.shape[0]
            or mx + center_r >= gray.shape[1]
        ):
            continue
        center_mean = float(np.mean(
            gray[my - center_r:my + center_r + 1, mx - center_r:mx + center_r + 1]
        ))
        if best_score >= score_floor and center_mean >= 130.0:
            anchors.append((float(cx), float(cy), float(mx), float(my), best_score, zone))
    return anchors


class AlignmentField:
    """Maps template pixel coords -> measured sheet coords."""

    def __init__(self, hmat: np.ndarray | None, residual_pts: np.ndarray, residual_off: np.ndarray, n_anchors: int):
        self._h = hmat
        self._pts = residual_pts      # (N,2) homography-projected anchor positions
        self._off = residual_off      # (N,2) measured - projected residuals
        self.n_anchors = n_anchors

    def map_point(self, x: float, y: float) -> tuple[int, int]:
        if self._h is not None:
            v = self._h @ np.array([x, y, 1.0])
            px, py = float(v[0] / v[2]), float(v[1] / v[2])
        else:
            px, py = float(x), float(y)
        if len(self._pts):
            d2 = np.sum((self._pts - (px, py)) ** 2, axis=1)
            k = min(RESIDUAL_NEIGHBORS, len(d2))
            idx = np.argpartition(d2, k - 1)[:k]
            # Component-wise median — one wrong-ring snap among the neighbors
            # must not drag the sample point (dense roll grid risk).
            rx = float(np.median(self._off[idx, 0]))
            ry = float(np.median(self._off[idx, 1]))
            rx = float(np.clip(rx, -RESIDUAL_CLIP_PX, RESIDUAL_CLIP_PX))
            ry = float(np.clip(ry, -RESIDUAL_CLIP_PX, RESIDUAL_CLIP_PX))
            px, py = px + rx, py + ry
        return int(round(px)), int(round(py))


def build_alignment(gray: np.ndarray, template: dict, search: int = 16):
    """Returns (AlignmentField | None, diagnostics dict)."""
    # Strict floor first: the roll-grid bubbles have digits PRINTED INSIDE
    # them — permissive floors let glyph edges become false anchors that
    # displace the whole header. Only when the strict tier finds almost
    # nothing (pale-ink prints / clean renders score 0.2-0.4) drop the floor,
    # and then require a DENSE set — sparse low-score anchors are glyph noise.
    anchors = detect_ring_anchors(gray, template, search=search)
    if len(anchors) < MIN_ANCHORS_FOR_FIT:
        for tier in (0.30, 0.22):
            lowered = detect_ring_anchors(gray, template, search=search, min_score=tier)
            if len(lowered) >= 150:
                anchors = lowered
                break
    diag = {
        'anchors': len(anchors),
        'rollAnchors': sum(1 for a in anchors if a[5] == 'roll'),
        'inliers': 0,
        'medianResidual': None,
        'medianOffset': None,
    }
    if len(anchors) < MIN_ANCHORS_FOR_FIT:
        return None, diag

    src = np.array([[a[0], a[1]] for a in anchors], np.float32)
    dst = np.array([[a[2], a[3]] for a in anchors], np.float32)
    hmat, mask = cv2.findHomography(src, dst, cv2.RANSAC, RANSAC_REPROJ_PX)
    if hmat is None:
        return None, diag
    inl = mask.ravel().astype(bool)
    if inl.sum() < MIN_ANCHORS_FOR_FIT:
        return None, diag

    # Residual field from ALL confident anchors, not only RANSAC inliers —
    # locally-drifted bands (e.g. header after a squeezed warp) are exactly the
    # anchors RANSAC rejects, yet they carry the correction we need. Cap the
    # magnitude so wrong-ring snaps (~one grid spacing) stay out.
    ones = np.ones((len(src), 1), np.float32)
    proj = (hmat @ np.hstack([src, ones]).T).T
    proj = proj[:, :2] / proj[:, 2:3]
    residuals = dst - proj
    norms = np.linalg.norm(residuals, axis=1)
    keep = norms <= (RESIDUAL_CLIP_PX + 5.0)
    med_res = float(np.median(norms[inl])) if inl.any() else float(np.median(norms))
    raw_offsets = np.linalg.norm(dst - src, axis=1)

    diag['inliers'] = int(inl.sum())
    diag['fieldAnchors'] = int(keep.sum())
    # Roll-zone anchors that actually landed within tolerance of the fitted
    # homography — the signal that matters for trusting map_point() in that
    # zone specifically, since a high *raw* rollAnchors count (pre-fit) can
    # still mean the homography doesn't actually model that zone well (e.g.
    # a fold runs through it): those points get residuals too large to keep,
    # so they're outliers here even though detect_ring_anchors found them.
    diag['rollFieldAnchors'] = sum(
        1 for a, k in zip(anchors, keep) if a[5] == 'roll' and k
    )
    # Same reasoning, one zone per answer-column block: a global homography
    # can be an excellent fit overall while barely touching a given 25-
    # question column (e.g. the fit anchors clustered elsewhere on the
    # page) — trusting map_point() there anyway silently samples a
    # neighboring row's bubbles. Per-column field-anchor counts let the
    # caller fall back to that column's own ring-translation offset instead.
    diag['columnFieldAnchors'] = {
        f'q{a}-{b}': sum(1 for anc, k in zip(anchors, keep) if anc[5] == f'q{a}-{b}' and k)
        for a, b in ANSWER_COLUMNS
    }
    # Same reasoning as rollFieldAnchors, one level over: the program/testName
    # block is a small, spatially isolated cluster (13 points total) off to
    # one side of the page. A homography fit mostly from the dense answer
    # grid can be an excellent global fit while having near-zero real
    # evidence there, silently extrapolating map_point() by whatever local
    # drift (fold, soft warp) that grid doesn't share.
    diag['programAnchors'] = sum(1 for a in anchors if a[5] in ('program', 'testName'))
    diag['programFieldAnchors'] = sum(
        1 for a, k in zip(anchors, keep) if a[5] in ('program', 'testName') and k
    )
    diag['medianResidual'] = round(med_res, 2)
    diag['medianOffset'] = round(float(np.median(raw_offsets)), 2)
    field = AlignmentField(
        hmat, proj[keep].astype(np.float64), residuals[keep].astype(np.float64), int(inl.sum())
    )
    return field, diag
