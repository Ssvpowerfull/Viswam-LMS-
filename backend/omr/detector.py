"""Sheet detection — ArUco first, then document quad + registration squares."""

from __future__ import annotations

import cv2
import numpy as np

from .aruco import detect_aruco_corners, warp_from_aruco
from .constants import CORNER_ORDER, WARP_VERIFICATION_ERROR
from .feature_locate import locate_by_features
from . import _engine as eng


def order_quad_points(pts):
    return eng.order_quad_points(pts)


def find_document_quad(img, target_aspect=0.7073, work_width=None):
    return eng.find_document_quad(img, target_aspect=target_aspect, work_width=work_width)


def warp_to_canonical(img, template):
    return eng.warp_to_canonical(img, template)


def verify_and_refine_corners(warped, template):
    return eng.verify_and_refine_corners(warped, template)


def _best_dark_square_in_roi(gray, x0, y0, x1, y1, expected_size):
    """Return (cx, cy, score) for the darkest square-ish blob in a ROI, or None."""
    h, w = gray.shape[:2]
    x0, y0 = max(0, int(x0)), max(0, int(y0))
    x1, y1 = min(w, int(x1)), min(h, int(y1))
    if x1 - x0 < 8 or y1 - y0 < 8:
        return None
    crop = gray[y0:y1, x0:x1]
    binaries = []
    _, otsu = cv2.threshold(crop, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    binaries.append(otsu)
    for cut in (60, 80, 100, 120):
        _, hard = cv2.threshold(crop, cut, 255, cv2.THRESH_BINARY_INV)
        binaries.append(hard)

    best = None
    for black in binaries:
        contours, _ = cv2.findContours(black, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in contours:
            bx, by, bw, bh = cv2.boundingRect(c)
            if bw < 4 or bh < 4:
                continue
            aspect = bw / float(bh)
            if not (0.45 < aspect < 2.2):
                continue
            size = (bw + bh) / 2.0
            size_ratio = size / max(expected_size, 1.0)
            if not (0.35 < size_ratio < 3.8):
                continue
            area = float(cv2.contourArea(c))
            if area < (expected_size * 0.2) ** 2:
                continue
            mask = np.zeros(crop.shape, np.uint8)
            cv2.drawContours(mask, [c], -1, 255, -1)
            mean_dark = float(255.0 - cv2.mean(crop, mask=mask)[0])
            # Prefer dark, roughly expected size, toward ROI center
            cx = x0 + bx + bw / 2.0
            cy = y0 + by + bh / 2.0
            size_score = 1.0 - min(abs(size_ratio - 1.0), 1.0)
            score = mean_dark * (0.55 + 0.45 * size_score)
            if best is None or score > best[2]:
                best = (cx, cy, score)

    if best is None:
        # Blob detection fails when the square's outline merges with adjacent
        # line art (e.g. touching a signature-box border) — every connected
        # component then has the wrong shape/size and gets filtered out even
        # though the square is clearly present. Correlation against a
        # synthetic filled-square kernel finds it without needing a clean
        # isolated blob.
        match = eng._template_match_dark_square(gray, x0, y0, x1, y1, expected_size)
        if match is not None:
            return match
    return best


def find_corners_in_original(image_bgr, template):
    """
    Locate the 4 printed black registration squares directly in the photo
    (desk / rotated / soft-margin captures) by searching each image corner.
    """
    corner_cfg = template.get('cornerMarkers') or {}
    points = corner_cfg.get('points') or {}
    if len(points) < 4:
        return {}, {'reason': 'no-cornerMarkers'}

    h, w = image_bgr.shape[:2]
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY)
    expected_size = float(corner_cfg.get('sizeNorm') or 0.046) * min(w, h)

    # Search windows near each physical corner of the frame (sheet usually fills most of it)
    frac = 0.38
    regions = {
        'tl': (0, 0, w * frac, h * frac),
        'tr': (w * (1 - frac), 0, w, h * frac),
        'br': (w * (1 - frac), h * (1 - frac), w, h),
        'bl': (0, h * (1 - frac), w * frac, h),
    }

    found = {}
    per = {}
    for name in CORNER_ORDER:
        x0, y0, x1, y1 = regions[name]
        hit = _best_dark_square_in_roi(gray, x0, y0, x1, y1, expected_size)
        per[name] = {
            'roi': [int(x0), int(y0), int(x1), int(y1)],
            'hit': None if hit is None else [round(hit[0], 1), round(hit[1], 1), round(hit[2], 1)],
        }
        if hit is not None and hit[2] >= 90:
            found[name] = (hit[0], hit[1])

    # 3-corner parallelogram recover
    if len(found) == 3:
        est = eng._estimate_missing_corner(found, points, w, h)
        if est:
            name, xy = est
            # Clamp into image
            found[name] = (float(np.clip(xy[0], 0, w - 1)), float(np.clip(xy[1], 0, h - 1)))

    return found, {'found': list(found.keys()), 'perCorner': per, 'expectedSizePx': expected_size}


def warp_from_original_corners(image_bgr, template, found):
    """Perspective-warp using corner centers found in the original photo."""
    if len(found) < 4:
        return None
    corner_cfg = template.get('cornerMarkers') or {}
    points = corner_cfg.get('points') or {}
    W, H = int(template['canonicalWidth']), int(template['canonicalHeight'])
    src = np.array([found[k] for k in CORNER_ORDER], dtype='float32')
    dst = np.array(
        [[points[k]['x'] * W, points[k]['y'] * H] for k in CORNER_ORDER],
        dtype='float32',
    )
    matrix = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(image_bgr, matrix, (W, H))
    if float(np.mean(warped)) < 40 or float(np.std(warped)) < 12:
        return None
    return warped


def warp_lock_score(warped_bgr, template) -> float:
    """
    0..1 score: registration squares should be near-black where expected,
    and page center should be light paper. Low score ⇒ bad soft warp.
    """
    corner_cfg = template.get('cornerMarkers') or {}
    points = corner_cfg.get('points') or {}
    if not points or warped_bgr is None:
        return 0.0
    H, W = warped_bgr.shape[:2]
    gray = cv2.cvtColor(warped_bgr, cv2.COLOR_BGR2GRAY)
    size = float(corner_cfg.get('sizeNorm') or 0.046) * ((W + H) / 2.0)
    half = max(4, int(size * 0.45))

    corner_dark = []
    for name in CORNER_ORDER:
        p = points.get(name)
        if not p:
            continue
        cx, cy = int(p['x'] * W), int(p['y'] * H)
        x0, x1 = max(0, cx - half), min(W, cx + half)
        y0, y1 = max(0, cy - half), min(H, cy + half)
        patch = gray[y0:y1, x0:x1]
        if patch.size == 0:
            corner_dark.append(0.0)
            continue
        # Use the darkest quartile — square interior beats mixed paper edges
        flat = patch.astype(np.float32).ravel()
        darkest = float(np.mean(np.sort(flat)[: max(1, len(flat) // 4)]))
        corner_dark.append(float(255.0 - darkest))

    cy0, cy1 = int(H * 0.40), int(H * 0.60)
    cx0, cx1 = int(W * 0.35), int(W * 0.65)
    center = gray[cy0:cy1, cx0:cx1]
    center_light = float(np.mean(center)) if center.size else 0.0

    if not corner_dark:
        return 0.0
    corner_score = float(np.mean([np.clip(d / 180.0, 0.0, 1.0) for d in corner_dark]))
    paper_score = float(np.clip((center_light - 70.0) / 130.0, 0.0, 1.0))
    return float(0.75 * corner_score + 0.25 * paper_score)


def find_paper_quad(image_bgr, work_width: int | None = None):
    """
    Segment the white sheet itself (bright + unsaturated) — survives busy
    backgrounds (bedsheets, desks, floors) and folds that break edge-based
    document contours. Returns a 4-point quad in original coords, or None.
    """
    h, w = image_bgr.shape[:2]
    if work_width is None:
        work_width = int(min(1800, max(1000, w)))
    scale = work_width / float(w) if w > work_width else 1.0
    small = (
        cv2.resize(image_bgr, (int(w * scale), int(h * scale))) if scale != 1.0 else image_bgr
    )
    sh, sw = small.shape[:2]
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    sat = hsv[..., 1]
    val = hsv[..., 2]

    # Adaptive brightness cut: paper is the bright mode of the scene.
    otsu_v, _ = cv2.threshold(val, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    v_thr = float(np.clip(otsu_v * 0.85, 100.0, 190.0))
    mask = ((sat < 80) & (val > v_thr)).astype(np.uint8) * 255

    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, kernel)
    mask = cv2.morphologyEx(
        mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9))
    )

    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    if not contours:
        return None
    biggest = max(contours, key=cv2.contourArea)
    area_frac = float(cv2.contourArea(biggest)) / float(sw * sh)
    if not (0.08 <= area_frac <= 0.98):
        return None

    hull = cv2.convexHull(biggest)
    peri = cv2.arcLength(hull, True)
    quad = None
    for eps in (0.02, 0.035, 0.05, 0.08):
        approx = cv2.approxPolyDP(hull, eps * peri, True)
        if len(approx) == 4:
            quad = approx.reshape(4, 2).astype(np.float32)
            break
    if quad is None:
        rect = cv2.minAreaRect(hull)
        quad = cv2.boxPoints(rect).astype(np.float32)

    quad = eng.order_quad_points(quad)
    # Degenerate / sliver quads are useless
    side = lambda a, b: float(np.linalg.norm(quad[a] - quad[b]))
    if min(side(0, 1), side(1, 2), side(2, 3), side(3, 0)) < 0.12 * min(sw, sh):
        return None
    return (quad / scale).astype(np.float32)


def localize_sheet(image_bgr, template, mode: str = 'auto'):
    """
    Enterprise localization cascade:
      1) ArUco (if markers printed)
      1.5) White-paper segmentation + black corner squares (busy backgrounds)
      2) Document contour + black corner squares (legacy Viswam sheets)
      3) Direct corner search on the original photo (gallery / rotated)
      4) Soft fallback only when warp-lock still looks usable

    mode:
      'auto'     — features first, then legacy paths (default)
      'legacy'   — skip the SIFT feature path (proven-exact on clean photos)
      'features' — SIFT feature path only; {'ok': False} when it can't lock
    """
    # --- Path A: ArUco ---
    aruco_info = detect_aruco_corners(image_bgr)
    if aruco_info.get('ok'):
        warped, ok, meta = warp_from_aruco(image_bgr, template, aruco_info)
        if ok and warped is not None:
            refined, found, corner_diag = verify_and_refine_corners(warped, template)
            if refined is not None:
                return {
                    'ok': True,
                    'warped': refined,
                    'method': 'aruco+corners',
                    'aligned': True,
                    'foundCorners': found,
                    'aruco': meta,
                    'diagnostics': {'corners': corner_diag},
                    'warpLock': warp_lock_score(refined, template),
                }
            if not (template.get('cornerMarkers') or {}).get('points'):
                return {
                    'ok': True,
                    'warped': warped,
                    'method': 'aruco',
                    'aligned': True,
                    'foundCorners': {k: True for k in CORNER_ORDER},
                    'aruco': meta,
                    'diagnostics': {},
                    'warpLock': warp_lock_score(warped, template),
                }
            return {
                'ok': True,
                'warped': warped,
                'method': 'aruco-soft',
                'aligned': True,
                'foundCorners': found,
                'aruco': meta,
                'diagnostics': {'corners': corner_diag},
                'softCornerFallback': True,
                'warpLock': warp_lock_score(warped, template),
            }

    # --- Path A1: SIFT registration against the template reference ---
    # Rotation/background/fold-tolerant; the rescue path for hard photos.
    # The feature warp frames the sheet, so the corner squares now sit near
    # their expected spots — refine on them to lock scale (critical for
    # similarity-mode warps whose vertical scale comes from header matches).
    if mode in ('auto', 'features'):
        feat_warped, feat_diag = locate_by_features(image_bgr, template)
        if feat_warped is not None:
            refined_f, found_f, corner_diag_f = verify_and_refine_corners(feat_warped, template)
            chosen = refined_f if refined_f is not None else feat_warped
            return {
                'ok': True,
                'warped': chosen,
                'method': 'features+corners' if refined_f is not None else 'features',
                'aligned': True,
                'foundCorners': found_f if refined_f is not None else {k: True for k in CORNER_ORDER},
                'aruco': aruco_info,
                'diagnostics': {'features': feat_diag, 'corners': corner_diag_f},
                'warpLock': warp_lock_score(chosen, template),
                'featureInliers': feat_diag.get('inliers'),
            }
        if mode == 'features':
            return {'ok': False, 'error': None, 'diagnostics': {'features': feat_diag}}

    # --- Path B: legacy document + registration marks ---
    warped, aligned = warp_to_canonical(image_bgr, template)
    refined, found, corner_diag = verify_and_refine_corners(warped, template)
    if refined is not None:
        return {
            'ok': True,
            'warped': refined,
            'method': 'document+corners',
            'aligned': aligned,
            'foundCorners': found,
            'aruco': aruco_info,
            'diagnostics': {'corners': corner_diag},
            'warpLock': warp_lock_score(refined, template),
        }

    # --- Path C: find black squares in the original photo and warp ---
    orig_found, orig_diag = find_corners_in_original(image_bgr, template)
    if len(orig_found) >= 4:
        direct = warp_from_original_corners(image_bgr, template, orig_found)
        if direct is not None:
            refined2, found2, corner_diag2 = verify_and_refine_corners(direct, template)
            if refined2 is not None:
                return {
                    'ok': True,
                    'warped': refined2,
                    'method': 'original-corners+refine',
                    'aligned': True,
                    'foundCorners': found2,
                    'aruco': aruco_info,
                    'diagnostics': {'corners': corner_diag2, 'originalCorners': orig_diag},
                    'warpLock': warp_lock_score(refined2, template),
                }
            lock = warp_lock_score(direct, template)
            if lock >= 0.32:
                return {
                    'ok': True,
                    'warped': direct,
                    'method': 'original-corners',
                    'aligned': True,
                    'foundCorners': orig_found,
                    'aruco': aruco_info,
                    'diagnostics': {'corners': corner_diag, 'originalCorners': orig_diag},
                    'warpLock': lock,
                }

    # --- Path C2: white-paper segmentation + registration marks ---
    # Last structured rescue for busy backgrounds (bedsheets, desks) where
    # both the document contour and the direct corner search fail.
    paper_quad = find_paper_quad(image_bgr)
    if paper_quad is not None:
        W, H = int(template['canonicalWidth']), int(template['canonicalHeight'])
        dst = np.array([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], dtype='float32')
        matrix = cv2.getPerspectiveTransform(paper_quad, dst)
        paper_warped = cv2.warpPerspective(image_bgr, matrix, (W, H))
        refined_p, found_p, corner_diag_p = verify_and_refine_corners(paper_warped, template)
        if refined_p is not None:
            return {
                'ok': True,
                'warped': refined_p,
                'method': 'paper+corners',
                'aligned': True,
                'foundCorners': found_p,
                'aruco': aruco_info,
                'diagnostics': {'corners': corner_diag_p},
                'warpLock': warp_lock_score(refined_p, template),
            }

    found_n = len(found or {})
    missing = [k for k in CORNER_ORDER if k not in (found or {})]
    lock = warp_lock_score(warped, template)

    # Soft fallback: keep coarse warp when page/corners are usable enough.
    # Teachers' phone photos often score ~0.3–0.5 on lock but still read OK.
    if (aligned or found_n >= 2) and lock >= 0.28:
        return {
            'ok': True,
            'warped': warped,
            'method': 'document-soft' if aligned else 'corners-soft',
            'aligned': aligned,
            'foundCorners': found,
            'aruco': aruco_info,
            'diagnostics': {'corners': corner_diag, 'originalCorners': orig_diag},
            'softCornerFallback': True,
            'missingCorners': missing,
            'warpLock': lock,
        }

    return {
        'ok': False,
        'warped': None,
        'method': 'corners',
        'aligned': aligned,
        'foundCorners': found,
        'aruco': aruco_info,
        'error': WARP_VERIFICATION_ERROR,
        'missingCorners': missing,
        'diagnostics': {'corners': corner_diag, 'originalCorners': orig_diag},
        'warpLock': lock,
    }
