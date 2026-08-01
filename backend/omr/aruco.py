"""ArUco marker detection for sheet localization / orientation / warp."""

from __future__ import annotations

import cv2
import numpy as np

from .constants import ARUCO_CORNER_IDS, ARUCO_DICT_NAME, CORNER_ORDER


def _get_aruco_dict():
    name = ARUCO_DICT_NAME
    dict_id = getattr(cv2.aruco, name, None)
    if dict_id is None:
        dict_id = cv2.aruco.DICT_4X4_50
    return cv2.aruco.getPredefinedDictionary(dict_id)


def _detector():
    dictionary = _get_aruco_dict()
    # OpenCV 4.7+ Detector API
    if hasattr(cv2.aruco, 'ArucoDetector'):
        params = cv2.aruco.DetectorParameters()
        return cv2.aruco.ArucoDetector(dictionary, params), 'new'
    return dictionary, 'legacy'


def detect_aruco_corners(image_bgr: np.ndarray) -> dict:
    """
    Detect TL/TR/BR/BL ArUco markers.
    Returns {ok, corners: {tl:[x,y],...}, ids, message}.
    """
    gray = cv2.cvtColor(image_bgr, cv2.COLOR_BGR2GRAY) if image_bgr.ndim == 3 else image_bgr
    det, mode = _detector()
    try:
        if mode == 'new':
            corners, ids, _rejected = det.detectMarkers(gray)
        else:
            corners, ids, _rejected = cv2.aruco.detectMarkers(gray, det)
    except Exception as exc:
        return {'ok': False, 'corners': {}, 'ids': [], 'message': f'ArUco detect failed: {exc}'}

    if ids is None or len(ids) == 0:
        return {'ok': False, 'corners': {}, 'ids': [], 'message': 'No ArUco markers found'}

    ids_flat = [int(i) for i in ids.flatten()]
    id_to_center = {}
    for i, marker_id in enumerate(ids_flat):
        pts = corners[i][0]  # 4x2
        center = pts.mean(axis=0)
        id_to_center[marker_id] = center.astype(np.float32)

    wanted = ARUCO_CORNER_IDS
    found = {}
    for name, mid in wanted.items():
        if mid in id_to_center:
            found[name] = id_to_center[mid].tolist()

    missing = [n for n in CORNER_ORDER if n not in found]
    if missing:
        return {
            'ok': False,
            'corners': found,
            'ids': ids_flat,
            'missing': missing,
            'message': f'Incomplete ArUco set — missing {", ".join(missing)}',
        }

    return {
        'ok': True,
        'corners': found,
        'ids': ids_flat,
        'missing': [],
        'message': 'ArUco corners detected',
    }


def warp_from_aruco(image_bgr: np.ndarray, template: dict, aruco_result: dict | None = None):
    """
    Perspective-correct sheet using 4 ArUco centers → canonical size.
    Returns (warped_bgr, True) or (None, False).
    """
    result = aruco_result or detect_aruco_corners(image_bgr)
    if not result.get('ok'):
        return None, False, result

    w = int(template['canonicalWidth'])
    h = int(template['canonicalHeight'])
    # Use template cornerMarker positions as destination when present,
    # otherwise full-bleed corners.
    cm = (template.get('cornerMarkers') or {}).get('points') or {}
    dst_pts = []
    src_pts = []
    for name in CORNER_ORDER:
        src_pts.append(result['corners'][name])
        if name in cm:
            dst_pts.append([cm[name]['x'] * w, cm[name]['y'] * h])
        else:
            # outer corners of page
            mapping = {
                'tl': [0, 0],
                'tr': [w - 1, 0],
                'br': [w - 1, h - 1],
                'bl': [0, h - 1],
            }
            dst_pts.append(mapping[name])

    src = np.array(src_pts, dtype=np.float32)
    dst = np.array(dst_pts, dtype=np.float32)
    matrix = cv2.getPerspectiveTransform(src, dst)
    warped = cv2.warpPerspective(image_bgr, matrix, (w, h))
    return warped, True, result
