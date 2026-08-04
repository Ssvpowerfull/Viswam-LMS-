"""SIFT feature registration against the printed template reference.

The decisive localization path for real-world photos: rotation-, scale-,
background- and fold-tolerant. Matches the photo onto the known template
render and warps straight to canonical frame — no corner heuristics.
"""

from __future__ import annotations

import os

import cv2
import numpy as np

MIN_GOOD_MATCHES = 25
MIN_INLIERS = 40
RATIO = 0.78
PHOTO_WORK_LONG_SIDE = 1800.0
REF_SCALE = 0.55

_CACHE: dict = {}


def _bubble_mask(template: dict, w: int, h: int, scale: float) -> np.ndarray:
    """255 everywhere except the bubble grids — repetitive circles alias SIFT
    matches into degenerate homographies, so keep only distinctive content
    (logo, headers, numbers, text, borders)."""
    mask = np.full((h, w), 255, np.uint8)
    radius = float(template.get('bubbleRadiusNorm', 0.00668))
    W = int(template['canonicalWidth'])
    H = int(template['canonicalHeight'])
    r = max(4, int(radius * (W + H) / 2.0 * 2.2 * scale))

    def block(nx, ny):
        cv2.circle(mask, (int(nx * W * scale), int(ny * H * scale)), r, 0, -1)

    for pos in template.get('rollNumber') or []:
        for opt in pos.get('options') or []:
            block(opt['x'], opt['y'])
    for section in ('program', 'testName'):
        for p in template.get(section) or []:
            block(p['x'], p['y'])
    for q in template.get('questions') or []:
        for opt in q.get('options') or []:
            block(opt['x'], opt['y'])
    return mask


def _reference_features(ref_path: str, template: dict):
    """Detect-and-cache SIFT features of the template reference render."""
    cached = _CACHE.get(ref_path)
    if cached is not None:
        return cached
    ref = cv2.imread(ref_path, cv2.IMREAD_GRAYSCALE)
    if ref is None:
        _CACHE[ref_path] = (None, None, None)
        return _CACHE[ref_path]
    small = cv2.resize(ref, None, fx=REF_SCALE, fy=REF_SCALE, interpolation=cv2.INTER_AREA)
    mask = _bubble_mask(template, small.shape[1], small.shape[0], REF_SCALE)
    sift = cv2.SIFT_create(nfeatures=6000)
    kp, des = sift.detectAndCompute(small, mask)
    _CACHE[ref_path] = (kp, des, sift)
    return _CACHE[ref_path]


def _homography_sane(hmat: np.ndarray, template: dict, photo_w: int, photo_h: int) -> bool:
    """Reject degenerate fits: the canonical sheet mapped back into the photo
    must be a convex, plausibly-sized, non-mirrored quad."""
    W = int(template['canonicalWidth'])
    H = int(template['canonicalHeight'])
    try:
        inv = np.linalg.inv(hmat)
    except np.linalg.LinAlgError:
        return False
    corners = np.array(
        [[0, 0, 1], [W - 1, 0, 1], [W - 1, H - 1, 1], [0, H - 1, 1]], np.float64
    ).T
    proj = inv @ corners
    if np.any(np.abs(proj[2]) < 1e-9):
        return False
    pts = (proj[:2] / proj[2]).T  # 4x2 in photo space

    # Convex + consistent winding (no bow-ties / mirror flips)
    crosses = []
    for i in range(4):
        a, b, c = pts[i], pts[(i + 1) % 4], pts[(i + 2) % 4]
        u, v = b - a, c - b
        crosses.append(float(u[0] * v[1] - u[1] * v[0]))
    if not (all(c > 0 for c in crosses) or all(c < 0 for c in crosses)):
        return False

    area = 0.5 * abs(
        sum(
            pts[i][0] * pts[(i + 1) % 4][1] - pts[(i + 1) % 4][0] * pts[i][1]
            for i in range(4)
        )
    )
    frac = area / float(photo_w * photo_h)
    if not (0.04 <= frac <= 1.5):
        return False

    # Side-length sanity: opposite sides within 3x of each other
    side = lambda i, j: float(np.linalg.norm(pts[i] - pts[j])) + 1e-6
    top, bottom = side(0, 1), side(3, 2)
    left, right = side(0, 3), side(1, 2)
    if max(top, bottom) / min(top, bottom) > 3.0:
        return False
    if max(left, right) / min(left, right) > 3.0:
        return False
    return True


def reference_image_path(template: dict) -> str | None:
    tpl_dir = template.get('_templateDir')
    if not tpl_dir:
        return None
    path = os.path.join(tpl_dir, 'omr_template_reference.png')
    return path if os.path.exists(path) else None


def locate_by_features(image_bgr: np.ndarray, template: dict):
    """
    Returns (warped_canonical_bgr | None, diag). Homography photo->reference
    via SIFT + ratio test + RANSAC. Handles any rotation, busy backgrounds,
    and moderate folds (residual curvature is ring-align's job downstream).
    """
    diag = {'ok': False, 'goodMatches': 0, 'inliers': 0}
    ref_path = reference_image_path(template)
    if not ref_path:
        diag['reason'] = 'no-reference-image'
        return None, diag
    kp_ref, des_ref, sift = _reference_features(ref_path, template)
    if des_ref is None:
        diag['reason'] = 'reference-unreadable'
        return None, diag

    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY) if image_bgr.ndim == 3 else image_bgr
    ph, pw = gray.shape[:2]
    scale = PHOTO_WORK_LONG_SIDE / max(ph, pw) if max(ph, pw) > PHOTO_WORK_LONG_SIDE else 1.0
    small = (
        cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
        if scale != 1.0
        else gray
    )
    kp, des = sift.detectAndCompute(small, None)
    if des is None or len(kp) < 50:
        diag['reason'] = 'photo-featureless'
        return None, diag

    matcher = cv2.BFMatcher(cv2.NORM_L2)
    pairs = matcher.knnMatch(des, des_ref, k=2)
    good = [m for m, n in (p for p in pairs if len(p) == 2) if m.distance < RATIO * n.distance]
    # One-to-one: many photo points matching the same ref keypoint create a
    # fake "consensus" burst at a single location. Keep only the best per ref.
    best_per_ref: dict = {}
    for m in good:
        prev = best_per_ref.get(m.trainIdx)
        if prev is None or m.distance < prev.distance:
            best_per_ref[m.trainIdx] = m
    good = list(best_per_ref.values())
    diag['goodMatches'] = len(good)
    if len(good) < MIN_GOOD_MATCHES:
        diag['reason'] = 'too-few-matches'
        return None, diag

    src = np.float32([kp[m.queryIdx].pt for m in good]) / scale
    dst = np.float32([kp_ref[m.trainIdx].pt for m in good]) / REF_SCALE
    hmat, mask = cv2.findHomography(src, dst, cv2.USAC_MAGSAC, 5.0)
    if hmat is None:
        diag['reason'] = 'no-homography'
        return None, diag
    inliers = int(mask.sum())
    diag['inliers'] = inliers
    if inliers < MIN_INLIERS:
        diag['reason'] = 'too-few-inliers'
        return None, diag

    # Spread check: a full homography needs inliers across the whole sheet;
    # clustered inliers (header-only) extrapolate garbage perspective.
    inl_ref = dst[mask.ravel().astype(bool)]
    W, H = int(template['canonicalWidth']), int(template['canonicalHeight'])
    spread_x = float(np.ptp(inl_ref[:, 0])) / W
    spread_y = float(np.ptp(inl_ref[:, 1])) / H
    diag['spread'] = [round(spread_x, 2), round(spread_y, 2)]

    use_hmat = None
    if (
        spread_x >= 0.35
        and spread_y >= 0.35
        and _homography_sane(hmat, template, image_bgr.shape[1], image_bgr.shape[0])
    ):
        use_hmat = hmat
        diag['mode'] = 'homography'
    else:
        # Clustered matches (features live mostly in the header band): fit a
        # 4-DOF similarity instead — rotation/scale/shift extrapolate safely,
        # and corner squares + ring-align refine the residual downstream.
        sim, sim_mask = cv2.estimateAffinePartial2D(
            src, dst, method=cv2.RANSAC, ransacReprojThreshold=6.0
        )
        if sim is None:
            diag['reason'] = 'no-similarity'
            return None, diag
        sim_inl = int(sim_mask.sum())
        diag['similarityInliers'] = sim_inl
        if sim_inl < MIN_INLIERS // 2 + 5:
            diag['reason'] = 'too-few-similarity-inliers'
            return None, diag
        scale_est = float(np.sqrt(abs(sim[0, 0] * sim[1, 1] - sim[0, 1] * sim[1, 0])))
        if not (0.25 <= scale_est <= 4.0):
            diag['reason'] = 'similarity-scale-implausible'
            return None, diag
        use_hmat = np.vstack([sim, [0.0, 0.0, 1.0]])
        diag['mode'] = 'similarity'

    warped = cv2.warpPerspective(image_bgr, use_hmat, (W, H))
    diag['ok'] = True
    return warped, diag
