#!/usr/bin/env python3
"""
OMR bubble-sheet scanner for the Viswam Edutech answer sheet.

Reads a photographed/scanned answer sheet image, aligns it to the
calibrated template (backend/scripts/omr/omr_template.json), and reads
back the Roll Number, Program, Test Name and the 100 question bubbles.

Usage:
    python omr_scanner.py <image_path> [--template <template_path>]

Always prints exactly one JSON object to stdout and exits 0, even on
failure (failure is communicated via {"ok": false, "error": "..."}) so
the Node caller never has to deal with a non-JSON stdout.
"""

import sys
import os
import json
import argparse

import numpy as np
import cv2

from .constants import CORNER_SEARCH_RADIUS_FACTOR

try:
    from PIL import Image, ImageOps
    HAS_PIL = True
except ImportError:
    HAS_PIL = False

DEFAULT_TEMPLATE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'omr_template.json')

# Darkness-score margins used when a per-image Otsu split can't be computed
# (degenerate / near-blank images).
FALLBACK_ABS_THRESHOLD = 60.0
MIN_REL_MARGIN = 12.0

# Winner-take-all answer detection (commercial single-choice OMR).
# Ambiguity margin is on the 0..1 confidence scale: if #1 and #2 are both
# above the adaptive threshold and within this gap, the question is
# Multiple Marked rather than forced to a single winner.
AMBIGUITY_CONFIDENCE_MARGIN = 0.12
# Absolute floor for treating a bubble as filled (after adaptive raise).
MIN_OPTION_CONFIDENCE = 0.38
# Reject the whole scan when mean per-question confidence falls below this.
MIN_SCAN_CONFIDENCE = 0.45
# Reject incomplete / low-confidence roll numbers (no manual correction path).
MIN_ROLL_CONFIDENCE = 0.50
# Pixel value below which a sample counts as "ink" for fill-ratio.
BUBBLE_INK_VALUE = 140

LOW_SCAN_CONFIDENCE_ERROR = (
    'Scan confidence too low. Retake with better lighting, focus, and the sheet fully in frame.'
)
ROLL_NUMBER_REJECT_ERROR = (
    'Roll number not clear. Retake with all roll-number bubbles clearly and uniquely filled.'
)

WARP_VERIFICATION_ERROR = (
    'Could not lock onto the sheet corners. Flatten the paper, keep all 4 black '
    'corner squares clearly in frame, and retake (or upload a clearer photo).'
)
CORNER_ORDER = ['tl', 'tr', 'br', 'bl']


def load_template(path):
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def read_image_any(path):
    """Load an image respecting EXIF orientation (phone photos)."""
    if HAS_PIL:
        try:
            with Image.open(path) as im:
                im = ImageOps.exif_transpose(im)
                im = im.convert('RGB')
                arr = np.array(im)
                return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)
        except Exception:
            pass
    # Fallback: plain cv2 read via numpy buffer (handles non-ASCII paths on Windows).
    data = np.fromfile(path, dtype=np.uint8)
    img = cv2.imdecode(data, cv2.IMREAD_COLOR)
    return img


def order_quad_points(pts):
    pts = np.array(pts, dtype='float32')
    s = pts.sum(axis=1)
    diff = np.diff(pts, axis=1).flatten()
    tl = pts[np.argmin(s)]
    br = pts[np.argmax(s)]
    tr = pts[np.argmin(diff)]
    bl = pts[np.argmax(diff)]
    return np.array([tl, tr, br, bl], dtype='float32')


# Corner search radius comes from constants.CORNER_SEARCH_RADIUS_FACTOR
DOC_MIN_AREA_FRAC = 0.08          # was 0.12 — allow more background around the sheet
# Keep below ~0.50 so the inner question-grid (~aspect 1.1 → diff≈0.55) stays
# rejected, while a perspective-skewed page (aspect ~0.85–0.95) still passes.
DOC_MAX_ASPECT_DIFF = 0.45


def _document_edge_map(gray, aggressive=False):
    """Edge map for document contour detection.

    Default = original-style Canny (stable on clean renders). Aggressive adds
    a softer Canny + adaptive morphological gradient for low-contrast phone
    photos (white sheet on a light desk).
    """
    g = cv2.GaussianBlur(gray, (5, 5), 0)
    if not aggressive:
        edges = cv2.Canny(g, 50, 150)
        return cv2.dilate(edges, np.ones((5, 5), np.uint8), iterations=1)
    edges = cv2.Canny(g, 30, 100)
    edges_soft = cv2.Canny(g, 15, 60)
    adapt = cv2.adaptiveThreshold(
        g, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 51, 7,
    )
    morph = cv2.morphologyEx(adapt, cv2.MORPH_GRADIENT, np.ones((3, 3), np.uint8))
    combined = cv2.bitwise_or(edges, edges_soft)
    combined = cv2.bitwise_or(combined, morph)
    return cv2.dilate(combined, np.ones((5, 5), np.uint8), iterations=2)


def _score_document_contours(contours, small_area, target_aspect, scale, img_w, img_h):
    """Shared contour scoring for find_document_quad. Returns
    (best_quad_original_coords_or_None, best_meta, diag_partial)."""
    best_quad = None
    best_score = -1.0
    best_meta = None
    rejected_area = 0
    rejected_aspect = 0
    near_misses = []

    for c in contours:
        area = float(cv2.contourArea(c))
        area_frac = area / small_area if small_area else 0.0
        if area_frac < DOC_MIN_AREA_FRAC:
            rejected_area += 1
            continue
        _x, _y, cw, ch = cv2.boundingRect(c)
        if cw == 0 or ch == 0:
            continue
        aspect = cw / float(ch)
        aspect_diff = abs(aspect - target_aspect) / max(target_aspect, 1e-6)
        if aspect_diff > DOC_MAX_ASPECT_DIFF:
            rejected_aspect += 1
            if len(near_misses) < 8:
                near_misses.append({
                    'areaFrac': round(area_frac, 4),
                    'aspect': round(aspect, 4),
                    'aspectDiff': round(aspect_diff, 4),
                    'reason': 'aspect',
                })
            continue

        peri = cv2.arcLength(c, True)
        approx = cv2.approxPolyDP(c, 0.02 * peri, True)
        used_approx = False
        if len(approx) == 4 and cv2.isContourConvex(approx):
            quad = approx.reshape(4, 2).astype('float32')
            used_approx = True
        else:
            rect = cv2.minAreaRect(c)
            quad = cv2.boxPoints(rect).astype('float32')

        score = area * (1.0 - min(aspect_diff, 1.0))
        # Prefer page-sized contours over smaller inner tables that sneak
        # through the aspect filter under strong perspective.
        if area_frac >= 0.35:
            score *= 1.35
        meta = {
            'areaFrac': round(area_frac, 4),
            'aspect': round(aspect, 4),
            'aspectDiff': round(aspect_diff, 4),
            'score': round(float(score), 2),
            'approx4': used_approx,
        }
        if score > best_score:
            best_score = score
            best_quad = quad
            best_meta = meta

    ordered = order_quad_points(best_quad / scale) if best_quad is not None else None
    return ordered, best_meta, {
        'rejectedByArea': rejected_area,
        'rejectedByAspect': rejected_aspect,
        'nearMisses': sorted(near_misses, key=lambda m: m['aspectDiff'])[:5],
        'contourCount': len(contours),
    }


def find_document_quad(img, target_aspect=0.7073, work_width=None):
    """Locate the 4-corner outer boundary of the answer sheet in a photo.

    Returns (quad_or_None, diagnostics). Quad is in ORIGINAL image coordinates.
    Tries a stable Canny edge map first, then an aggressive low-contrast pass
    if nothing matched — so phone photos of white-on-desk sheets still work
    without destabilizing clean/synthetic fixtures.

    work_width defaults higher on multi-megapixel phone captures so the sheet
    edge stays sharp enough for an accurate perspective crop before bubble read.
    """
    h, w = img.shape[:2]
    if work_width is None:
        # Cap keeps detection fast; floor preserves legacy fixture behavior.
        work_width = int(min(1800, max(1000, w)))
    scale = work_width / float(w) if w > work_width else 1.0
    small = cv2.resize(img, (int(w * scale), int(h * scale))) if scale != 1.0 else img.copy()
    sh, sw = small.shape[:2]
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    small_area = float(sw * sh)

    ordered = None
    best_meta = None
    pass_stats = None
    edge_mode = 'canny'

    for aggressive in (False, True):
        edges = _document_edge_map(gray, aggressive=aggressive)
        contours, _ = cv2.findContours(edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        ordered, best_meta, pass_stats = _score_document_contours(
            contours, small_area, target_aspect, scale, w, h,
        )
        edge_mode = 'aggressive' if aggressive else 'canny'
        if ordered is not None:
            break

    diag = {
        'found': ordered is not None,
        'imageSize': [int(w), int(h)],
        'workSize': [int(sw), int(sh)],
        'targetAspect': round(float(target_aspect), 4),
        'minAreaFrac': DOC_MIN_AREA_FRAC,
        'maxAspectDiff': DOC_MAX_ASPECT_DIFF,
        'edgeMode': edge_mode,
        'contourCount': pass_stats['contourCount'] if pass_stats else 0,
        'rejectedByArea': pass_stats['rejectedByArea'] if pass_stats else 0,
        'rejectedByAspect': pass_stats['rejectedByAspect'] if pass_stats else 0,
        'nearMisses': pass_stats['nearMisses'] if pass_stats else [],
        'best': best_meta,
        'reason': None,
        'quadNorm': None,
        'confidence': 0.0,
    }

    if ordered is None:
        near_misses = diag['nearMisses']
        if near_misses:
            nearest = min(near_misses, key=lambda m: m['aspectDiff'])
            diag['reason'] = (
                f'no contour within aspect tolerance '
                f'(nearest aspect={nearest["aspect"]} diff={nearest["aspectDiff"]}, '
                f'areaFrac={nearest["areaFrac"]}; '
                f'rejected area={diag["rejectedByArea"]} aspect={diag["rejectedByAspect"]} '
                f'of {diag["contourCount"]})'
            )
        elif diag['rejectedByArea'] and not diag['rejectedByAspect']:
            diag['reason'] = (
                f'all {diag["contourCount"]} contours below area floor '
                f'({DOC_MIN_AREA_FRAC:.0%} of frame); rejectedByArea={diag["rejectedByArea"]}'
            )
        else:
            diag['reason'] = (
                f'no document contour found '
                f'(contours={diag["contourCount"]}, rejectedByArea={diag["rejectedByArea"]}, '
                f'rejectedByAspect={diag["rejectedByAspect"]}, edgeMode={edge_mode})'
            )
        return None, diag

    # Full-bleed / already-cropped captures: a contour covering ~the whole frame
    # is usually the page content border, not a sheet-on-desk outline. Warping
    # through it shifts registration marks. Prefer the resize fallback.
    if best_meta and best_meta['areaFrac'] >= 0.88:
        diag['found'] = False
        diag['reason'] = (
            f'contour covers {best_meta["areaFrac"]:.0%} of frame — treating as '
            f'already-cropped (skip perspective); edgeMode={edge_mode}'
        )
        diag['best'] = best_meta
        return None, diag

    area_conf = float(np.clip((best_meta['areaFrac'] - DOC_MIN_AREA_FRAC) / 0.35, 0.0, 1.0))
    aspect_conf = float(np.clip(1.0 - best_meta['aspectDiff'] / DOC_MAX_ASPECT_DIFF, 0.0, 1.0))
    confidence = round(0.55 * area_conf + 0.45 * aspect_conf, 4)
    diag['confidence'] = confidence
    diag['reason'] = (
        f'quad found areaFrac={best_meta["areaFrac"]} aspect={best_meta["aspect"]} '
        f'score={best_meta["score"]} confidence={confidence} edgeMode={edge_mode}'
    )
    diag['quadNorm'] = [
        [round(float(p[0] / w), 5), round(float(p[1] / h), 5)] for p in ordered
    ]
    return ordered, diag


def warp_to_canonical(img, template):
    W, H = template['canonicalWidth'], template['canonicalHeight']
    quad, _diag = find_document_quad(img, target_aspect=W / float(H))
    if quad is not None:
        dst = np.array([[0, 0], [W - 1, 0], [W - 1, H - 1], [0, H - 1]], dtype='float32')
        matrix = cv2.getPerspectiveTransform(quad, dst)
        warped = cv2.warpPerspective(img, matrix, (W, H))
        return warped, True
    # Fallback: assume the capture is already reasonably cropped to the sheet.
    warped = cv2.resize(img, (W, H))
    return warped, False


def _template_match_dark_square(gray, x0, y0, x1, y1, expected_size):
    """Isolation-based fallback for a printed corner square.

    Contour/blob detection fails whenever the square's own outline merges
    with adjacent line art (e.g. a signature-box border touching the corner
    mark) — the connected component then has the wrong aspect/size and gets
    filtered out even though the square is clearly there.

    Plain kernel correlation (matchTemplate against a filled-square kernel)
    is NOT safe here: normalized cross-correlation can peak at 1.0 against
    an unrelated dense/dark region (e.g. answer-grid lines) that merely has
    locally low variance, with no actual isolated square. Instead, scan for
    a k-sized window that is genuinely dark (a real mark) AND surrounded by
    a substantially lighter ring (real paper margin) — the defining visual
    signature of a printed corner square, which a dense grid interior does
    not have. Returns (cx, cy, score) or None.
    """
    h, w = gray.shape[:2]
    x0, y0 = max(0, int(x0)), max(0, int(y0))
    x1, y1 = min(w, int(x1)), min(h, int(y1))
    if x1 - x0 < 10 or y1 - y0 < 10:
        return None
    crop = gray[y0:y1, x0:x1].astype(np.float32)
    k = max(5, int(round(expected_size * 0.82)))
    if k % 2 == 0:
        k += 1
    win = int(k * 2.2)
    if win % 2 == 0:
        win += 1
    if win >= min(crop.shape[:2]):
        return None
    inner = cv2.blur(crop, (k, k))
    outer = cv2.blur(crop, (win, win))
    ring = (win * win * outer - k * k * inner) / float(win * win - k * k)
    isolation = ring - inner
    mask = (inner < 140) & (ring > 190)
    scored = np.where(mask, isolation, -1e9)
    iy, ix = np.unravel_index(int(np.argmax(scored)), scored.shape)
    best_score = float(scored[iy, ix])
    if best_score < 80:
        return None
    return (float(x0 + ix), float(y0 + iy), best_score)


def detect_corner_square(gray, expected_cx, expected_cy, search_radius, expected_size):
    """Looks for the printed black registration square within a search window
    around its expected canonical position. Returns
    (center_xy_or_None, candidate_diag).
    """
    h, w = gray.shape[:2]
    x0 = max(0, int(expected_cx - search_radius))
    x1 = min(w, int(expected_cx + search_radius))
    y0 = max(0, int(expected_cy - search_radius))
    y1 = min(h, int(expected_cy + search_radius))
    diag = {
        'expected': [round(float(expected_cx), 1), round(float(expected_cy), 1)],
        'searchWindow': [x0, y0, x1, y1],
        'candidates': 0,
        'reason': None,
    }
    if x1 <= x0 or y1 <= y0:
        diag['reason'] = 'empty-search-window'
        return None, diag
    crop = gray[y0:y1, x0:x1]

    # Try Otsu, then a darker fixed cut — phone photos of crumpled sheets often
    # fail Otsu when the window includes gray paper shadow.
    binaries = []
    _, otsu = cv2.threshold(crop, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)
    binaries.append(otsu)
    for cut in (90, 70, 110):
        _, hard = cv2.threshold(crop, cut, 255, cv2.THRESH_BINARY_INV)
        binaries.append(hard)

    best = None
    best_dist = None
    considered = 0
    for black in binaries:
        contours, _ = cv2.findContours(black, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in contours:
            bx, by, bw, bh = cv2.boundingRect(c)
            if bw == 0 or bh == 0:
                continue
            aspect = bw / float(bh)
            if not (0.45 < aspect < 2.2):
                continue
            size_ratio = ((bw + bh) / 2.0) / max(expected_size, 1.0)
            if not (0.28 < size_ratio < 3.5):
                continue
            area = float(cv2.contourArea(c))
            if area < (expected_size * 0.25) ** 2:
                continue
            ccx, ccy = x0 + bx + bw / 2.0, y0 + by + bh / 2.0
            dist = ((ccx - expected_cx) ** 2 + (ccy - expected_cy) ** 2) ** 0.5
            if dist > search_radius:
                continue
            considered += 1
            if best is None or dist < best_dist:
                best = (ccx, ccy)
                best_dist = dist

    diag['candidates'] = considered
    if best is None:
        # Blob detection failed — the square may be touching/merged with
        # adjacent line art (signature box, table border). Try correlation.
        match = _template_match_dark_square(gray, x0, y0, x1, y1, expected_size)
        if match is not None:
            mcx, mcy, score = match
            dist = ((mcx - expected_cx) ** 2 + (mcy - expected_cy) ** 2) ** 0.5
            if dist <= search_radius:
                diag['reason'] = f'found via template-match dist={dist:.1f}px score={score:.1f}'
                diag['detected'] = [round(mcx, 1), round(mcy, 1)]
                diag['distancePx'] = round(float(dist), 2)
                diag['method'] = 'template-match'
                return (mcx, mcy), diag
        diag['reason'] = f'no square-ish dark blob in radius={search_radius:.1f}px'
        return None, diag
    diag['reason'] = f'found dist={best_dist:.1f}px'
    diag['detected'] = [round(float(best[0]), 1), round(float(best[1]), 1)]
    diag['distancePx'] = round(float(best_dist), 2)
    return best, diag


def _estimate_missing_corner(found: dict, expected: dict, W: int, H: int):
    """Complete a 3-corner set using parallelogram geometry (tl+br == tr+bl)."""
    missing = [k for k in CORNER_ORDER if k not in found]
    if len(missing) != 1 or len(found) != 3:
        return None
    m = missing[0]
    # Vector identity: tl + br = tr + bl
    pts = {k: np.array(found[k], dtype=np.float64) for k in found}
    exp = {
        k: np.array([expected[k]['x'] * W, expected[k]['y'] * H], dtype=np.float64)
        for k in CORNER_ORDER
    }
    if m == 'tl':
        est = pts['tr'] + pts['bl'] - pts['br']
    elif m == 'tr':
        est = pts['tl'] + pts['br'] - pts['bl']
    elif m == 'br':
        est = pts['tr'] + pts['bl'] - pts['tl']
    else:  # bl
        est = pts['tl'] + pts['br'] - pts['tr']
    # Keep estimate near expected template position (avoid wild extrapolation)
    if float(np.linalg.norm(est - exp[m])) > max(W, H) * 0.12:
        est = exp[m]
    return m, (float(est[0]), float(est[1]))


def verify_and_refine_corners(warped, template):
    """Confirms the 4 printed registration squares landed where the template
    says they should after the initial warp, then re-warps using their
    actual centers to correct any residual skew the coarse document-quad
    detection left behind.

    Returns (refined_or_None, found_corners_dict, diagnostics).
    Soft recovery: 3 corners → estimate the 4th; still returns None only when
    fewer than 2 corners are found (caller may keep the coarse warp).
    """
    corner_cfg = template.get('cornerMarkers')
    if not corner_cfg:
        return warped, {}, {
            'found': [],
            'missing': [],
            'reason': 'no-cornerMarkers-in-template',
            'perCorner': {},
            'searchRadiusPx': 0,
            'expectedSizePx': 0,
        }

    W, H = template['canonicalWidth'], template['canonicalHeight']
    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
    expected_size_px = corner_cfg['sizeNorm'] * ((W + H) / 2.0)
    search_radius = expected_size_px * CORNER_SEARCH_RADIUS_FACTOR

    found = {}
    per_corner = {}
    for name, p in corner_cfg['points'].items():
        ecx, ecy = p['x'] * W, p['y'] * H
        result, cdiag = detect_corner_square(gray, ecx, ecy, search_radius, expected_size_px)
        per_corner[name] = cdiag
        if result:
            found[name] = result

    missing = [k for k in CORNER_ORDER if k not in found]
    estimated = []
    if len(found) == 3:
        est = _estimate_missing_corner(found, corner_cfg['points'], W, H)
        if est:
            name, xy = est
            found[name] = xy
            estimated.append(name)
            missing = [k for k in CORNER_ORDER if k not in found]

    diag = {
        'found': [k for k in CORNER_ORDER if k in found and k not in estimated],
        'missing': missing,
        'estimated': estimated,
        'searchRadiusPx': round(float(search_radius), 2),
        'expectedSizePx': round(float(expected_size_px), 2),
        'perCorner': per_corner,
        'reason': None,
        'expectedNorm': {
            k: {'x': round(float(p['x']), 5), 'y': round(float(p['y']), 5)}
            for k, p in corner_cfg['points'].items()
        },
        'detectedWarpedNorm': {
            k: {
                'x': round(float(xy[0] / W), 5),
                'y': round(float(xy[1] / H), 5),
            }
            for k, xy in found.items()
        },
    }

    if len(found) < 4:
        diag['reason'] = (
            f'missing corners {missing} '
            f'(found={diag["found"]}, searchRadius={search_radius:.1f}px)'
        )
        # Partial: return coarse warp so caller can soft-fallback
        return None, found, diag

    src = np.array([found[k] for k in CORNER_ORDER], dtype='float32')
    dst = np.array(
        [[corner_cfg['points'][k]['x'] * W, corner_cfg['points'][k]['y'] * H] for k in CORNER_ORDER],
        dtype='float32',
    )
    refine_matrix = cv2.getPerspectiveTransform(src, dst)
    refined = cv2.warpPerspective(warped, refine_matrix, (W, H))
    # Reject degenerate refine (near-black / collapsed)
    if float(np.mean(refined)) < 40 or float(np.std(refined)) < 12:
        diag['reason'] = 'refine-collapsed-kept-coarse'
        return None, found, diag
    if estimated:
        diag['reason'] = (
            f'3 corners + estimated {estimated} (searchRadius={search_radius:.1f}px)'
        )
    else:
        diag['reason'] = f'all 4 corners verified (searchRadius={search_radius:.1f}px)'
    return refined, found, diag


def _stage(stage_id, label, passed, detail=''):
    return {
        'id': stage_id,
        'label': label,
        'pass': bool(passed),
        'detail': detail or '',
    }


def _map_warped_corners_to_original(found_warped, warp_matrix_inv, img_w, img_h):
    """Project corner centers from warped space back to normalized original coords."""
    out = {}
    if warp_matrix_inv is None:
        return out
    for name, (cx, cy) in found_warped.items():
        pt = np.array([[[cx, cy]]], dtype='float32')
        mapped = cv2.perspectiveTransform(pt, warp_matrix_inv)[0][0]
        out[name] = {
            'x': round(float(mapped[0] / img_w), 5),
            'y': round(float(mapped[1] / img_h), 5),
            'found': True,
        }
    return out


def quick_check(image_path, template_path, save_corrected_path=None, persist_crop=True):
    """Lightweight per-frame check for the live auto-capture polling loop.

    Always returns pipeline `stages` (Document Boundary / Corner Detection /
    Blur / Lighting / Perspective / Ready) with pass/fail + detail, plus an
    `overlay` payload (normalized quads/corners) for the camera debug view.
    When `save_corrected_path` is set and a sheet quad is found, writes the
    perspective-cropped flat sheet (Adobe Scan style) for the camera preview.
    `persist_crop=False` skips that write (live peek frames).
    status values: searching | no-corners | partial | dark | glare | blurry | ready | quality-low
    """
    if not os.path.exists(image_path):
        return {'ok': False, 'status': 'error', 'message': 'Image not found'}
    # This module's own load_template()/read_image_any() (below) don't set
    # _templateDir, which the SIFT feature-registration path (used by
    # _localize_best_orientation for rotation-tolerant localization) needs to
    # find the reference render — without it, SIFT silently never engages
    # and localization falls back to a rotation-confusable legacy path.
    from .template_loader import load_template as _load_template_full
    from .template_loader import read_image_any as _read_image_any_full
    from .camera_pipeline import (
        CAMERA_QUALITY_ERROR,
        COVERAGE_HARD_FLOOR,
        _MIN_WARP_LOCK,
        coverage_score,
        enhance_camera_document,
        log_camera_metrics,
        quad_fill_fraction,
        quad_geometry_metrics,
        registration_error_px,
        _validate_camera_sheet,
    )
    template = _load_template_full(template_path)
    img = _read_image_any_full(image_path)
    if img is None:
        return {'ok': False, 'status': 'error', 'message': 'Could not read image'}

    ih, iw = img.shape[:2]
    stages = []
    overlay = {
        'imageWidth': iw,
        'imageHeight': ih,
        'documentQuad': None,
        'perspectiveQuad': None,
        'cornerMarkers': [],
    }
    # Latest perspective-warped sheet (canonical size) — saved for camera crop UI.
    crop_bgr = {'img': None, 'qualityScores': None}

    def _persist_crop():
        warped_img = crop_bgr.get('img')
        if not persist_crop or not save_corrected_path or warped_img is None:
            return False
        try:
            parent = os.path.dirname(save_corrected_path)
            if parent:
                os.makedirs(parent, exist_ok=True)
            # Camera-only Adobe Scan enhance — upload path never hits this.
            try:
                out = enhance_camera_document(warped_img)['finalBgr']
            except Exception:
                out = warped_img
            if out.ndim == 2:
                out = cv2.cvtColor(out, cv2.COLOR_GRAY2BGR)
            ok = cv2.imwrite(
                save_corrected_path,
                out,
                [cv2.IMWRITE_JPEG_QUALITY, 95],
            )
            return bool(ok) and os.path.exists(save_corrected_path)
        except Exception:
            return False

    def finish(status, message, sheet_detected, **extra):
        blocking = next((s['id'] for s in stages if not s['pass']), None)
        ready_pass = status == 'ready'
        # Ensure Ready stage reflects final outcome.
        stages[:] = [s for s in stages if s['id'] != 'ready']
        stages.append(_stage('ready', 'Ready', ready_pass, message if ready_pass else f'blocked by {blocking or status}'))
        # Only write a crop for a frame that passed every live gate — never
        # freeze a mottled desk/laptop "enhance" of a too-far capture.
        cropped = _persist_crop() if ready_pass else False
        payload = {
            'ok': True,
            'status': status,
            'message': message,
            'sheetDetected': sheet_detected,
            'blockingStage': None if ready_pass else (blocking or status),
            'stages': stages,
            'overlay': overlay,
            'croppedImageSaved': cropped,
            **extra,
        }
        if crop_bgr.get('qualityScores'):
            payload['qualityScores'] = crop_bgr['qualityScores']
        if crop_bgr.get('fillFraction') is not None:
            payload['fillFraction'] = crop_bgr['fillFraction']
        # Always log a compact line for server-side diagnosis.
        try:
            print(
                f'[omr-quick] status={status} blocking={payload["blockingStage"]} '
                f'fill={crop_bgr.get("fillFraction")} '
                f'crop={"Y" if cropped else "N"} msg={message!r} stages='
                + ','.join(f'{s["id"]}={"P" if s["pass"] else "F"}' for s in stages),
                file=sys.stderr,
            )
        except Exception:
            pass
        return payload

    # --- Lighting (raw frame) ---
    raw_gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    raw_brightness = float(np.mean(raw_gray))
    if raw_brightness < QUICK_DARK_MEAN:
        stages.append(_stage('lighting', 'Lighting', False, f'raw brightness={raw_brightness:.1f} < {QUICK_DARK_MEAN}'))
        stages.append(_stage('blur', 'Blur', False, 'skipped'))
        stages.append(_stage('document_boundary', 'Document Boundary', False, 'skipped'))
        stages.append(_stage('perspective', 'Perspective', False, 'skipped'))
        stages.append(_stage('corner_detection', 'Corner Detection', False, 'skipped'))
        return finish(
            'dark',
            'Increase lighting.',
            False,
            brightness=round(raw_brightness, 1),
            diagnostics={'document': {'found': False, 'reason': 'skipped-dark'}, 'corners': {}},
        )
    stages.append(_stage('lighting', 'Lighting', True, f'raw brightness={raw_brightness:.1f}'))

    # --- Blur (raw frame) ---
    raw_blur_var = float(cv2.Laplacian(raw_gray, cv2.CV_64F).var())
    if raw_blur_var < QUICK_MIN_BLUR_VAR:
        stages.append(_stage('blur', 'Blur', False, f'raw var={raw_blur_var:.1f} < {QUICK_MIN_BLUR_VAR}'))
        stages.append(_stage('document_boundary', 'Document Boundary', False, 'skipped'))
        stages.append(_stage('perspective', 'Perspective', False, 'skipped'))
        stages.append(_stage('corner_detection', 'Corner Detection', False, 'skipped'))
        return finish(
            'blurry',
            'Image is blurry. Please hold the sheet steady.',
            False,
            blurVariance=round(raw_blur_var, 1),
            diagnostics={'document': {'found': False, 'reason': 'skipped-blurry'}, 'corners': {}},
        )
    stages.append(_stage('blur', 'Blur', True, f'raw var={raw_blur_var:.1f}'))

    # --- Document Boundary + Perspective ---
    # Hierarchical multi-candidate localization (camera_localize.py):
    # generates page-boundary candidates from several independent methods
    # (adaptive threshold / Canny / morphology / Hough lines / edge-density
    # / paper-color segmentation / document-contour), scores each on
    # geometry+photometry, registers the top-K against the template
    # independently, and ranks by a weighted combination — never trusting a
    # single contour search's first guess. The existing ArUco/SIFT/
    # document+corners cascade (scanner._localize_best_orientation, tried at
    # every 90° rotation) stays in the running as one more candidate in that
    # same ensemble (camera_localize._legacy_cascade_candidate) rather than
    # being thrown out — it remains the most accurate single method on a
    # well-lit, well-framed capture, and only loses the ranking when its own
    # confidence signals are genuinely weak. Never falls back to "the
    # largest contour" or "the image bounds" as the page — see
    # camera_localize.py's module docstring for the full stage breakdown.
    W, H = template['canonicalWidth'], template['canonicalHeight']
    from .camera_localize import localize_camera_document
    debug_dir = None
    if save_corrected_path:
        # Stage 6 debug overlays only for the gating quick-check / final
        # camera-prep calls, not the live peek loop (persist_crop=False) —
        # that fires every ~400ms while aiming and would flood disk with
        # thrown-away-frame overlays for no diagnostic benefit.
        stem = os.path.splitext(os.path.basename(save_corrected_path))[0] or 'scan'
        debug_dir = os.path.join(os.path.dirname(os.path.abspath(save_corrected_path)), 'trace', stem, 'localize')
    # fast_mode for the live peek loop only (persist_crop=False fires every
    # ~400ms while the teacher is aiming) — the full multi-method ensemble
    # measured 0.85-11s per call depending on background complexity, which
    # would freeze the live camera view. The gating decision (persist_crop
    # =True) always gets the full ensemble; the client budgets up to 15s
    # for that one call and getting it right matters more than latency.
    hier = localize_camera_document(img, template, debug_dir=debug_dir, fast_mode=not persist_crop)
    if hier.get('ok'):
        loc = {
            'ok': True,
            'warped': hier['warped'],
            'aligned': hier.get('aligned', True),
            'softCornerFallback': not hier.get('cornersOk', True),
            'foundCorners': hier.get('foundCorners') or {},
            'warpLock': hier.get('warpLock'),
            'method': hier.get('chosenMethod'),
            'diagnostics': {'corners': hier.get('cornerDiag') or {}},
        }
    else:
        loc = {'ok': False, 'error': hier.get('message')}
    best = (loc, 'unknown', 0)

    # Even before a full lock, draw edges + fill guidance when we can see paper.
    early_quad = None
    early_fill = 0.0
    try:
        from .detector import find_paper_quad as _find_paper_quad_early
        early_quad = _find_paper_quad_early(img)
        if early_quad is None:
            early_quad, _ = find_document_quad(img, target_aspect=W / float(H))
        if early_quad is not None:
            ordered_e = order_quad_points(early_quad)
            overlay['documentQuad'] = [
                [round(float(x) / iw, 5), round(float(y) / ih, 5)] for x, y in ordered_e
            ]
            early_fill = quad_fill_fraction(ordered_e, iw, ih)
            crop_bgr['fillFraction'] = round(early_fill, 4)
    except Exception:
        pass

    if not loc or not loc.get('ok'):
        reason = (loc or {}).get('error') or 'not found'
        doc_diag = {'found': False, 'reason': reason, 'fillFraction': round(early_fill, 4)}
        # Tiny sheet in frame with no lock — guide closer. Mid-range fill
        # without a lock still searches (do not reject on coverage alone).
        if early_quad is not None and early_fill < COVERAGE_HARD_FLOOR:
            stages.append(_stage('document_boundary', 'Document Boundary', True, 'sheet visible but small'))
            stages.append(_stage('perspective', 'Perspective', False, 'skipped — move closer'))
            stages.append(
                _stage('fill', 'Sheet Fill', False, f'fill={early_fill:.0%} coverage={coverage_score(early_fill):.0f}')
            )
            stages.append(_stage('corner_detection', 'Corner Detection', False, 'skipped'))
            return finish(
                'too-far',
                'Move closer.',
                True,
                fillFraction=round(early_fill, 4),
                diagnostics={'document': doc_diag, 'corners': {}},
            )
        stages.append(_stage('document_boundary', 'Document Boundary', False, reason))
        stages.append(_stage('perspective', 'Perspective', False, 'skipped — no document quad'))
        stages.append(_stage('corner_detection', 'Corner Detection', False, 'skipped'))
        return finish(
            'searching',
            'Align the sheet.',
            False,
            fillFraction=round(early_fill, 4),
            diagnostics={'document': doc_diag, 'corners': {}},
        )

    warped = loc['warped']
    crop_bgr['img'] = warped

    # Live green border + fill gate — always in original photo coordinates so
    # the camera preview can draw Adobe Scan–style edges while the teacher aims.
    # Prefer paper segmentation on busy desks; fall back to contour quad.
    fill_frac = 0.0
    raw_quad = None
    try:
        from .detector import find_paper_quad as _find_paper_quad
        raw_quad = _find_paper_quad(img)
        if raw_quad is None:
            raw_quad, _raw_diag = find_document_quad(img, target_aspect=W / float(H))
        if raw_quad is not None:
            ordered = order_quad_points(raw_quad)
            overlay['documentQuad'] = [
                [round(float(x) / iw, 5), round(float(y) / ih, 5)] for x, y in ordered
            ]
            fill_frac = quad_fill_fraction(ordered, iw, ih)
    except Exception:
        pass
    crop_bgr['fillFraction'] = round(fill_frac, 4)

    # NOTE: a raw-quad "is this the full image frame" geometric check was
    # tried here and reverted — find_paper_quad/find_document_quad degrade
    # to the exact frame bounds (0px corner distance) BOTH when the detector
    # gave up on a cluttered desk scene AND when a sheet genuinely, correctly
    # fills ~100% of frame (a real good sample measured fillFraction=0.9985
    # with identical 0,0,0,0 corner distances to the bad reproduction case).
    # That geometry cannot tell the two apart in this codebase — verified by
    # testing against both before deciding this. Template registration error
    # (below) actually separates them: ~9px max on the good sample vs ~25px
    # average on the bad one.
    doc_diag = {
        'found': True,
        'reason': loc.get('method') or 'localized',
        'rotation': best[1],
        'fillFraction': round(fill_frac, 4),
    }
    stages.append(_stage('document_boundary', 'Document Boundary', True, doc_diag['reason']))
    stages.append(
        _stage('perspective', 'Perspective', True, f"warped to {W}x{H} ({doc_diag['reason']})")
    )

    # Coverage is informational here — never block a successful localization
    # solely on fill. Combined quality (after corners) decides accept/reject;
    # the camera auto-zooms to enlarge small sheets in the live preview.
    cov_s = coverage_score(fill_frac if fill_frac > 0 else None)
    stages.append(
        _stage('fill', 'Sheet Fill', True, f'fill={fill_frac:.0%} coverageScore={cov_s:.0f}')
    )

    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)

    # Re-check lighting/blur on the warped sheet (more meaningful than raw).
    lighting_status, brightness, overexposed = analyze_lighting(gray)
    if lighting_status == 'dark':
        stages[0] = _stage('lighting', 'Lighting', False, f'warped brightness={brightness:.1f}')
        stages.append(_stage('corner_detection', 'Corner Detection', False, 'skipped'))
        return finish(
            'dark',
            'Increase lighting.',
            True,
            brightness=round(brightness, 1),
            diagnostics={'document': doc_diag, 'corners': {}},
        )
    if lighting_status == 'glare':
        stages[0] = _stage(
            'lighting',
            'Lighting',
            False,
            f'glare overexposed={overexposed:.3f} > {QUICK_GLARE_FRACTION}',
        )
        stages.append(_stage('corner_detection', 'Corner Detection', False, 'skipped'))
        return finish(
            'glare',
            'Reduce glare.',
            True,
            brightness=round(brightness, 1),
            overexposedFraction=round(overexposed, 3),
            diagnostics={'document': doc_diag, 'corners': {}},
        )
    stages[0] = _stage('lighting', 'Lighting', True, f'warped brightness={brightness:.1f}')

    blur_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    if blur_var < QUICK_MIN_BLUR_VAR:
        stages[1] = _stage('blur', 'Blur', False, f'warped var={blur_var:.1f} < {QUICK_MIN_BLUR_VAR}')
        stages.append(_stage('corner_detection', 'Corner Detection', False, 'skipped'))
        return finish(
            'blurry',
            'Image is blurry. Please hold the sheet steady.',
            True,
            blurVariance=round(blur_var, 1),
            diagnostics={'document': doc_diag, 'corners': {}},
        )
    stages[1] = _stage('blur', 'Blur', True, f'warped var={blur_var:.1f}')

    # --- Corner Detection ---
    matrix_inv = None
    refined, found, corner_diag = verify_and_refine_corners(warped, template)
    if refined is not None:
        crop_bgr['img'] = refined
        warped = refined
        gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
    detected_orig = _map_warped_corners_to_original(found, matrix_inv, iw, ih)
    # Also plot expected corner positions projected to original for the overlay
    # — only meaningful when matrix_inv maps canonical space back to the raw
    # photo; with no crop yet to fall back to (see matrix_inv comment above)
    # there's nothing sane to project, so skip it.
    corner_markers = []
    corner_cfg = template.get('cornerMarkers') or {}
    if matrix_inv is not None:
        for name in CORNER_ORDER:
            expected = corner_cfg.get('points', {}).get(name)
            if expected:
                ept = np.array([[[expected['x'] * W, expected['y'] * H]]], dtype='float32')
                mapped = cv2.perspectiveTransform(ept, matrix_inv)[0][0]
                entry = {
                    'id': name,
                    'x': round(float(mapped[0] / iw), 5),
                    'y': round(float(mapped[1] / ih), 5),
                    'found': name in found,
                }
                if name in detected_orig:
                    entry['detectedX'] = detected_orig[name]['x']
                    entry['detectedY'] = detected_orig[name]['y']
                corner_markers.append(entry)
            elif name in detected_orig:
                corner_markers.append({'id': name, **detected_orig[name]})
    overlay['cornerMarkers'] = corner_markers

    if refined is None:
        missing = corner_diag.get('missing') or [k for k in CORNER_ORDER if k not in found]
        if not found:
            stages.append(
                _stage('corner_detection', 'Corner Detection', False, corner_diag.get('reason') or 'no corners')
            )
            return finish(
                'no-corners',
                'Unable to detect OMR sheet.',
                True,
                cornersFound=[],
                missingCorners=missing,
                diagnostics={'document': doc_diag, 'corners': corner_diag},
            )
        stages.append(
            _stage(
                'corner_detection',
                'Corner Detection',
                False,
                corner_diag.get('reason') or f'missing {missing}',
            )
        )
        return finish(
            'partial',
            'Move the sheet completely inside the frame.',
            True,
            cornersFound=list(found.keys()),
            missingCorners=missing,
            diagnostics={'document': doc_diag, 'corners': corner_diag},
        )

    # Estimated corner (e.g. finger covering one square) — usable for a full
    # scan soft-fallback, but live auto-capture should wait for a cleaner frame.
    estimated = corner_diag.get('estimated') or []
    if estimated:
        stages.append(
            _stage(
                'corner_detection',
                'Corner Detection',
                False,
                corner_diag.get('reason') or f'estimated {estimated}',
            )
        )
        return finish(
            'partial',
            'One corner mark is unclear — flatten the sheet and keep all 4 black squares visible.',
            True,
            cornersFound=[k for k in CORNER_ORDER if k not in estimated],
            missingCorners=list(estimated),
            diagnostics={'document': doc_diag, 'corners': corner_diag},
        )

    stages.append(_stage('corner_detection', 'Corner Detection', True, corner_diag.get('reason') or 'all 4 found'))

    # Camera-only quality gate — reject before OMR rather than invent answers.
    # `warp_lock` reflects the ORIGINAL localization's confidence (before this
    # function's own registration-square re-verification, which can be fooled
    # by dark square-ish clutter in a busy background — a keyboard's keys,
    # for example — landing near the expected corner positions in a bad warp).
    # `loc.get('warpLock') or 0.85` used to silently upgrade a real 0.0 (no
    # confidence at all) to 0.85 (high confidence), since 0.0 is falsy in
    # Python — that let a garbage full-scene warp through as 'ready'. Use the
    # real score, and gate on the same aligned/corners_ok signal the
    # (already-correct) camera_pipeline.prepare_camera_sheet reject uses,
    # instead of hardcoding both to True.
    warp_lock = float(loc.get('warpLock') if loc.get('warpLock') is not None else 0.0)
    aligned = bool(loc.get('aligned'))
    soft = bool(loc.get('softCornerFallback'))
    corners_ok = (not soft) and len(loc.get('foundCorners') or {}) >= 4
    quad_metrics = quad_geometry_metrics(raw_quad, iw, ih) if raw_quad is not None else None
    reg_err = registration_error_px(corner_diag)
    # NOTE: a templateRegistrationErrorPx hard-reject (>15px) was tried here
    # and reverted after a proper 150-image validation (49 real distinct
    # sheets + real production review captures + controlled synthetic
    # difficult/invalid sets — see VALIDATION_REPORT.md). Result:
    # registration-error-alone scored AUC=0.31 (WORSE than random) at
    # separating valid from invalid captures. The real "good" distribution
    # ranges up to 34.9px — above the one confirmed-bad reproduction's
    # 25.5px — so a two-example threshold (which is all that existed before
    # this validation) does not generalize; it would have rejected a large
    # fraction of genuinely good captures. Root cause: registration error
    # measures whether the FOUND region aligns well to the template, not
    # whether that region is actually the document vs. confused background —
    # most background-heavy synthetic captures still correctly localize the
    # real sheet and ignore the background, so this metric doesn't separate
    # them. Kept: the warpLock/aligned/corners_ok floor below, which is an
    # independent bug fix (a `warpLock or 0.85` bug silently upgrading a
    # genuine 0.0 score), not a tuned threshold.
    will_reject = bool((not aligned and warp_lock < _MIN_WARP_LOCK) or (not corners_ok and warp_lock < 0.70))
    log_camera_metrics(
        'quick_check.decision',
        cornerCoordinates=(quad_metrics or {}).get('corners'),
        pageWidthRaw=iw,
        pageHeightRaw=ih,
        pageWidthWarped=int(warped.shape[1]),
        pageHeightWarped=int(warped.shape[0]),
        warpLock=round(warp_lock, 3),
        localizationConfidence=round(len(found) / 4.0, 3) if isinstance(found, dict) else 0.0,
        areaRatio=(quad_metrics or {}).get('areaRatio', round(fill_frac, 4)),
        perspectiveAngleDeg=(quad_metrics or {}).get('perspectiveAngleDeg'),
        templateRegistrationErrorPx=round(reg_err, 2) if reg_err is not None else None,
        method=loc.get('method'),
        aligned=aligned,
        cornersOk=corners_ok,
        soft=soft,
        willReject=will_reject,
    )
    if (not aligned and warp_lock < _MIN_WARP_LOCK) or (not corners_ok and warp_lock < 0.70):
        stages.append(
            _stage(
                'quality',
                'Image Quality',
                False,
                f'weak localization lock={warp_lock:.2f} aligned={aligned} cornersOk={corners_ok}',
            )
        )
        crop_bgr['img'] = None
        return finish(
            'quality-low',
            CAMERA_QUALITY_ERROR,
            True,
            cornersFound=CORNER_ORDER,
            warpLock=round(warp_lock, 3),
            fillFraction=round(fill_frac, 4),
            diagnostics={'document': doc_diag, 'corners': corner_diag},
        )
    ok_q, q_msg, q_scores = _validate_camera_sheet(
        warped,
        template=template,
        corners_ok=corners_ok,
        aligned=aligned,
        warp_lock=warp_lock,
        fill_fraction=fill_frac,
    )
    crop_bgr['qualityScores'] = q_scores
    if not ok_q:
        stages.append(_stage('quality', 'Image Quality', False, q_msg or 'failed'))
        crop_bgr['img'] = None
        msg = (q_msg or CAMERA_QUALITY_ERROR).strip()
        low = msg.lower()
        if low.startswith('move closer'):
            status = 'too-far'
        elif low.startswith('hold steady'):
            status = 'blurry'
        elif 'light' in low:
            status = 'dark'
        else:
            status = 'quality-low'
        return finish(
            status,
            msg or CAMERA_QUALITY_ERROR,
            True,
            cornersFound=CORNER_ORDER,
            blurVariance=round(blur_var, 1),
            brightness=round(brightness, 1),
            qualityScores=q_scores,
            fillFraction=round(fill_frac, 4),
            diagnostics={'document': doc_diag, 'corners': corner_diag},
        )
    stages.append(
        _stage(
            'quality',
            'Image Quality',
            True,
            f"combined={q_scores.get('combinedQuality')} "
            f"fill={fill_frac:.0%} blur={q_scores.get('blurScore')}",
        )
    )

    return finish(
        'ready',
        'OMR Sheet Detected',
        True,
        cornersFound=CORNER_ORDER,
        blurVariance=round(blur_var, 1),
        brightness=round(brightness, 1),
        qualityScores=q_scores,
        fillFraction=round(fill_frac, 4),
        diagnostics={'document': doc_diag, 'corners': corner_diag},
    )


def _sample_bubble_pixels(gray, cx, cy, radius_px):
    """Interior disc of a bubble (slightly inside the printed ring)."""
    r = max(3, int(radius_px * 0.62))
    x0, x1 = max(0, cx - r), min(gray.shape[1], cx + r)
    y0, y1 = max(0, cy - r), min(gray.shape[0], cy + r)
    if x1 <= x0 or y1 <= y0:
        return None
    patch = gray[y0:y1, x0:x1]
    yy, xx = np.ogrid[:patch.shape[0], :patch.shape[1]]
    pcx, pcy = (x1 - x0) / 2.0, (y1 - y0) / 2.0
    mask = (xx - pcx) ** 2 + (yy - pcy) ** 2 <= r ** 2
    if not mask.any():
        return None
    return patch[mask].astype(np.float32)


def bubble_fill_score(gray, cx, cy, radius_px):
    """Higher = darker/more filled. Samples a disc slightly smaller than the
    printed ring so the ring's own ink doesn't bias an unmarked bubble."""
    pixels = _sample_bubble_pixels(gray, cx, cy, radius_px)
    if pixels is None:
        return 0.0
    return float(np.mean(255.0 - pixels))


def bubble_metrics(gray, cx, cy, radius_px):
    """Per-bubble fill ratio (0..1) and darkness score (0..255).

    fill_ratio = fraction of interior pixels darker than BUBBLE_INK_VALUE
    (pencil/pen ink). darkness = mean(255 - pixel), matching bubble_fill_score.
    """
    pixels = _sample_bubble_pixels(gray, cx, cy, radius_px)
    if pixels is None:
        return 0.0, 0.0
    darkness = float(np.mean(255.0 - pixels))
    fill_ratio = float(np.mean(pixels < BUBBLE_INK_VALUE))
    return fill_ratio, darkness


def compute_global_threshold(all_scores):
    """Otsu split over every bubble's darkness score on the sheet.

    Robust to lighting/scan quality because it adapts per-image instead of
    using one fixed brightness cutoff.
    """
    if len(all_scores) < 10:
        return FALLBACK_ABS_THRESHOLD
    arr = np.array(all_scores, dtype=np.float32)
    lo, hi = float(arr.min()), float(arr.max())
    if hi - lo < 5:
        return FALLBACK_ABS_THRESHOLD
    scaled = np.clip((arr - lo) / (hi - lo) * 255, 0, 255).astype(np.uint8)
    otsu_val, _ = cv2.threshold(scaled, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    threshold = lo + (otsu_val / 255.0) * (hi - lo)
    return max(threshold, FALLBACK_ABS_THRESHOLD * 0.5)


def option_confidence(fill_ratio, darkness, darkness_threshold):
    """Combine fill ratio + darkness into a 0..1 'is this bubble filled?' score."""
    # Darkness relative to the sheet-adaptive Otsu split.
    dark_conf = float(np.clip((darkness - darkness_threshold * 0.45) / max(darkness_threshold, 1.0), 0.0, 1.0))
    # ~50% ink-dark pixels ≈ fully filled pencil mark.
    fill_conf = float(np.clip(fill_ratio / 0.50, 0.0, 1.0))
    return float(0.55 * dark_conf + 0.45 * fill_conf)


def adaptive_option_threshold(option_confidences, darkness_threshold):
    """Per-question adaptive floor: global MIN plus a raise based on this
    question's own option spread so faint print noise can't win."""
    if not option_confidences:
        return MIN_OPTION_CONFIDENCE
    arr = np.array(option_confidences, dtype=np.float32)
    # Raise the bar when every option looks similarly unmarked (noise floor).
    median_c = float(np.median(arr))
    raised = median_c + 0.18
    # Also require the winner's raw darkness to clear the sheet Otsu (converted
    # roughly into confidence space) so blank questions stay blank.
    otsu_as_conf = option_confidence(0.15, darkness_threshold, darkness_threshold)
    return float(max(MIN_OPTION_CONFIDENCE, min(0.72, raised), otsu_as_conf * 0.85))


def pick_single(options_scores, threshold):
    """options_scores: list of (label, score). Returns (label_or_None, confidence, ambiguous).

    Used for roll-digit / program / test-name columns (exactly one bubble).
    """
    ranked = sorted(options_scores, key=lambda t: -t[1])
    top_label, top_score = ranked[0]
    second_score = ranked[1][1] if len(ranked) > 1 else 0.0
    if top_score < threshold:
        return None, 0.0, False
    margin = top_score - second_score
    ambiguous = margin < MIN_REL_MARGIN
    confidence = float(np.clip(margin / 80.0, 0.0, 1.0)) if not ambiguous else 0.35
    return top_label, confidence, ambiguous


def pick_winner(options_metrics, darkness_threshold, ambiguity_margin=AMBIGUITY_CONFIDENCE_MARGIN):
    """Winner-take-all single-choice decoder for one question.

    options_metrics: list of (label, fill_ratio, darkness)
    Returns dict with marked labels (0 / 1 / 2+), status, question confidence,
    and per-bubble metrics. Only genuine dual-fills become Multiple Marked —
    never "every option above a global darkness cutoff".
    """
    bubbles = {}
    scored = []
    for label, fill_ratio, darkness in options_metrics:
        conf = option_confidence(fill_ratio, darkness, darkness_threshold)
        bubbles[label] = {
            'fillRatio': round(float(fill_ratio), 4),
            'darkness': round(float(darkness), 2),
            'confidence': round(float(conf), 4),
        }
        scored.append((label, conf, fill_ratio, darkness))

    ranked = sorted(scored, key=lambda t: -t[1])
    top_label, top_conf, top_fill, top_dark = ranked[0]
    second_label, second_conf, second_fill, second_dark = (
        ranked[1] if len(ranked) > 1 else (None, 0.0, 0.0, 0.0)
    )

    threshold = adaptive_option_threshold(
        [c for _, c, _, _ in scored],
        darkness_threshold,
    )

    # Clearly blank: nothing clears the adaptive bar.
    if top_conf < threshold:
        blank_conf = float(np.clip(1.0 - top_conf, 0.0, 1.0))
        return {
            'marked': [],
            'status': 'blank',
            'confidence': round(blank_conf, 4),
            'threshold': round(threshold, 4),
            'bubbles': bubbles,
        }

    # Genuine multiple mark: two bubbles both look filled and are close.
    # Also catch cases where both have strong fill ratios even if confidence
    # gap is a bit wider (heavy dual pencil marks).
    dual_filled = (
        second_label is not None
        and second_conf >= threshold
        and (
            (top_conf - second_conf) < ambiguity_margin
            or (top_fill >= 0.35 and second_fill >= 0.35 and (top_conf - second_conf) < ambiguity_margin * 2.0)
        )
    )
    if dual_filled:
        marked = [top_label, second_label]
        # Include any further options that also clear the bar within the margin.
        for label, conf, fill, _dark in ranked[2:]:
            if conf >= threshold and (top_conf - conf) < ambiguity_margin and fill >= 0.30:
                marked.append(label)
        return {
            'marked': marked,
            'status': 'multi',
            'confidence': round(float(min(top_conf, 1.0 - (top_conf - second_conf))), 4),
            'threshold': round(threshold, 4),
            'bubbles': bubbles,
        }

    # Winner-take-all: exactly one answer.
    margin = top_conf - second_conf
    question_conf = float(np.clip(0.55 * top_conf + 0.45 * np.clip(margin / 0.35, 0.0, 1.0), 0.0, 1.0))
    return {
        'marked': [top_label],
        'status': 'answered',
        'confidence': round(question_conf, 4),
        'threshold': round(threshold, 4),
        'bubbles': bubbles,
    }


QUICK_MIN_BLUR_VAR = 25.0
QUICK_DARK_MEAN = 50.0
# A normal, well-lit sheet is MOSTLY white paper — a clean reference render
# measures ~64% of pixels at pure 255 and mean brightness ~239. Glare has to
# clear both those readings by a wide margin before we call it out, or every
# ordinary scan would trip a false "reduce glare".
QUICK_GLARE_FRACTION = 0.90


def analyze_lighting(gray):
    """Cheap brightness/glare read on a grayscale image.

    Returns (status, mean_brightness, overexposed_fraction) where status is
    one of 'ok' | 'dark' | 'glare'.
    """
    mean_brightness = float(np.mean(gray))
    overexposed_fraction = float(np.mean(gray > 250))
    if mean_brightness < QUICK_DARK_MEAN:
        return 'dark', mean_brightness, overexposed_fraction
    if overexposed_fraction > QUICK_GLARE_FRACTION:
        return 'glare', mean_brightness, overexposed_fraction
    return 'ok', mean_brightness, overexposed_fraction


def scan(image_path, template_path, save_corrected_path=None):
    if not os.path.exists(image_path):
        return {'ok': False, 'error': f'Image not found: {image_path}'}
    template = load_template(template_path)
    img = read_image_any(image_path)
    if img is None:
        return {'ok': False, 'error': f'Could not read image: {image_path}'}

    warped, aligned = warp_to_canonical(img, template)

    refined, foundCorners, _corner_diag = verify_and_refine_corners(warped, template)
    if refined is None:
        missing = [k for k in CORNER_ORDER if k not in foundCorners]
        return {
            'ok': False,
            'error': WARP_VERIFICATION_ERROR,
            'missingCorners': missing,
        }
    warped = refined

    if save_corrected_path:
        try:
            os.makedirs(os.path.dirname(save_corrected_path), exist_ok=True)
            cv2.imwrite(save_corrected_path, warped, [cv2.IMWRITE_JPEG_QUALITY, 90])
        except Exception:
            pass  # Best-effort — a failed save shouldn't fail the whole scan.

    gray = cv2.cvtColor(warped, cv2.COLOR_BGR2GRAY)
    W, H = template['canonicalWidth'], template['canonicalHeight']
    radius_px = template['bubbleRadiusNorm'] * ((W + H) / 2.0)

    warnings = []
    if not aligned:
        warnings.append('sheet-boundary-not-detected: recovered via registration-mark refinement')

    blur_var = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    if blur_var < 30:
        warnings.append('image-may-be-blurry')

    def px(norm_x, norm_y):
        return int(round(norm_x * W)), int(round(norm_y * H))

    all_scores = []
    # Per-bubble metrics for questions (label, fill, darkness) — darkness also
    # feeds the global Otsu threshold used by roll/program/test-name.
    question_metrics = {}

    # Roll number: 10 positions, 10 digits each
    roll_positions = []
    for pos in sorted(template['rollNumber'], key=lambda p: p['position']):
        opts = []
        for opt in pos['options']:
            cx, cy = px(opt['x'], opt['y'])
            score = bubble_fill_score(gray, cx, cy, radius_px)
            all_scores.append(score)
            opts.append((str(opt['digit']), score))
        roll_positions.append(opts)

    # Program: 6 labels
    program_opts = []
    for p in template['program']:
        cx, cy = px(p['x'], p['y'])
        score = bubble_fill_score(gray, cx, cy, radius_px)
        all_scores.append(score)
        program_opts.append((p['label'], score))

    # Test name: 7 labels
    testname_opts = []
    for p in template['testName']:
        cx, cy = px(p['x'], p['y'])
        score = bubble_fill_score(gray, cx, cy, radius_px)
        all_scores.append(score)
        testname_opts.append((p['label'], score))

    # Questions: 100 x 4 — capture fill ratio + darkness for winner-take-all.
    for q in template['questions']:
        opts = []
        for opt in q['options']:
            cx, cy = px(opt['x'], opt['y'])
            fill_ratio, darkness = bubble_metrics(gray, cx, cy, radius_px)
            all_scores.append(darkness)
            opts.append((opt['label'], fill_ratio, darkness))
        question_metrics[q['number']] = opts

    threshold = compute_global_threshold(all_scores)

    # --- Assemble roll number ---
    roll_digits = []
    roll_confidences = []
    roll_ambiguous_positions = []
    for idx, opts in enumerate(roll_positions):
        label, conf, ambiguous = pick_single(opts, threshold)
        if label is None:
            roll_digits.append('_')
            warnings.append(f'roll-number-position-{idx + 1}-unmarked')
        elif ambiguous:
            roll_digits.append(label)
            roll_ambiguous_positions.append(idx + 1)
            warnings.append(f'roll-number-position-{idx + 1}-ambiguous')
        else:
            roll_digits.append(label)
        roll_confidences.append(conf)
    roll_number = ''.join(roll_digits)
    roll_mean_conf = float(np.mean(roll_confidences)) if roll_confidences else 0.0
    roll_number_complete = (
        '_' not in roll_number
        and not roll_ambiguous_positions
        and roll_mean_conf >= MIN_ROLL_CONFIDENCE
    )

    # Hard-reject incomplete / low-confidence roll numbers — no manual-fix path.
    if not roll_number_complete:
        return {
            'ok': False,
            'error': ROLL_NUMBER_REJECT_ERROR,
            'rollNumber': roll_number,
            'rollNumberComplete': False,
            'rollNumberConfidence': round(roll_mean_conf, 3),
            'rollNumberAmbiguousPositions': roll_ambiguous_positions,
            'warnings': warnings,
            'aligned': aligned,
            'cornersVerified': True,
            'blurVariance': round(blur_var, 1),
            'threshold': round(float(threshold), 2),
            'correctedImageSaved': bool(save_corrected_path) and os.path.exists(save_corrected_path or ''),
        }

    # --- Program ---
    program_label, program_conf, program_ambiguous = pick_single(program_opts, threshold)
    if program_label is None:
        warnings.append('program-unmarked')
    elif program_ambiguous:
        warnings.append('program-ambiguous')

    # --- Test name ---
    testname_label, testname_conf, testname_ambiguous = pick_single(testname_opts, threshold)
    if testname_label is None:
        warnings.append('test-name-unmarked')
    elif testname_ambiguous:
        warnings.append('test-name-ambiguous')

    # --- Answers (winner-take-all, one choice per question) ---
    answers = {}
    answer_details = {}
    question_confidences = []
    multi_marked = []
    skipped = []
    for qnum in sorted(question_metrics.keys()):
        decision = pick_winner(question_metrics[qnum], threshold)
        marked = decision['marked']
        answers[str(qnum)] = marked
        answer_details[str(qnum)] = {
            'status': decision['status'],
            'confidence': decision['confidence'],
            'threshold': decision['threshold'],
            'bubbles': decision['bubbles'],
            'marked': marked,
        }
        question_confidences.append(decision['confidence'])
        if decision['status'] == 'multi':
            multi_marked.append(qnum)
        elif decision['status'] == 'blank':
            skipped.append(qnum)

    answered_count = 100 - len(skipped)

    scan_confidence = float(np.mean(question_confidences)) if question_confidences else 0.0
    # Blend in roll/program/test so a shaky header can't hide behind good answers.
    header_parts = [roll_mean_conf]
    if program_label is not None:
        header_parts.append(program_conf)
    if testname_label is not None:
        header_parts.append(testname_conf)
    header_conf = float(np.mean(header_parts)) if header_parts else 0.0
    overall_confidence = float(0.75 * scan_confidence + 0.25 * header_conf)

    if overall_confidence < MIN_SCAN_CONFIDENCE:
        return {
            'ok': False,
            'error': LOW_SCAN_CONFIDENCE_ERROR,
            'scanConfidence': round(overall_confidence, 3),
            'rollNumber': roll_number,
            'rollNumberComplete': True,
            'rollNumberConfidence': round(roll_mean_conf, 3),
            'warnings': warnings,
            'aligned': aligned,
            'cornersVerified': True,
            'blurVariance': round(blur_var, 1),
            'threshold': round(float(threshold), 2),
            'correctedImageSaved': bool(save_corrected_path) and os.path.exists(save_corrected_path or ''),
        }

    return {
        'ok': True,
        'aligned': aligned,
        'cornersVerified': True,
        'blurVariance': round(blur_var, 1),
        'threshold': round(float(threshold), 2),
        'rollNumber': roll_number,
        'rollNumberComplete': True,
        'rollNumberConfidence': round(roll_mean_conf, 3),
        'rollNumberAmbiguousPositions': [],
        'program': program_label,
        'programConfidence': round(program_conf, 3),
        'testName': testname_label,
        'testNameConfidence': round(testname_conf, 3),
        'answers': answers,
        'answerDetails': answer_details,
        'answeredCount': answered_count,
        'multiMarkedQuestions': multi_marked,
        'skippedQuestions': skipped,
        'scanConfidence': round(overall_confidence, 3),
        'questionConfidenceMean': round(scan_confidence, 3),
        'warnings': warnings,
        'correctedImageSaved': bool(save_corrected_path) and os.path.exists(save_corrected_path or ''),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('image_path')
    parser.add_argument('--template', default=DEFAULT_TEMPLATE)
    parser.add_argument('--mode', choices=['full', 'quick'], default='full')
    parser.add_argument('--save-corrected', default=None, help='Path to save the aligned/corrected sheet image (full mode only)')
    args = parser.parse_args()

    try:
        if args.mode == 'quick':
            result = quick_check(args.image_path, args.template)
        else:
            result = scan(args.image_path, args.template, save_corrected_path=args.save_corrected)
    except Exception as e:  # noqa: BLE001 - always report as JSON, never crash the caller
        result = {'ok': False, 'error': f'{type(e).__name__}: {e}'}

    print(json.dumps(result))
    sys.exit(0)


if __name__ == '__main__':
    main()
