"""Template + image I/O — the only place that touches disk/JSON for the
OMR pipeline. Everything downstream works with plain numpy arrays and the
parsed template dict.
"""

from __future__ import annotations

import json
import os

import cv2
import numpy as np

try:
    from PIL import Image, ImageOps

    _HAS_PIL = True
except ImportError:
    _HAS_PIL = False

try:
    # iPhone gallery uploads are HEIC even when the filename ends in .jpg.
    from pillow_heif import register_heif_opener

    register_heif_opener()
except ImportError:
    pass


def load_template(path: str) -> dict:
    """Loads the physical answer-sheet layout (bubble coordinates, corner
    marker positions) — this is sheet *data*, unrelated to how it's scanned."""
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def template_size(template: dict) -> tuple[int, int]:
    return int(template['canonicalWidth']), int(template['canonicalHeight'])


def bubble_radius_px(template: dict) -> float:
    w, h = template_size(template)
    return float(template.get('bubbleRadiusNorm', 0.0065)) * ((w + h) / 2.0)


def corner_marker_size_px(template: dict) -> float:
    markers = template.get('cornerMarkers') or {}
    w, h = template_size(template)
    return float(markers.get('sizeNorm', 0.045)) * ((w + h) / 2.0)


def read_image_any(path: str) -> np.ndarray | None:
    """Loads a photo respecting EXIF orientation — phones routinely store
    portrait photos as landscape pixels + an EXIF rotation tag, and a naive
    cv2.imread ignores that tag entirely."""
    if not path or not os.path.exists(path):
        return None
    if _HAS_PIL:
        try:
            with Image.open(path) as im:
                im = ImageOps.exif_transpose(im)
                im = im.convert('RGB')
                arr = np.array(im)
                return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)
        except Exception:
            pass
    # PIL unavailable or failed — fall back to a locale-safe path read.
    try:
        data = np.fromfile(path, dtype=np.uint8)
        return cv2.imdecode(data, cv2.IMREAD_COLOR)
    except Exception:
        return None


def write_jpeg(path: str, bgr: np.ndarray, quality: int = 95) -> bool:
    try:
        parent = os.path.dirname(path)
        if parent:
            os.makedirs(parent, exist_ok=True)
        ok = bool(cv2.imwrite(path, bgr, [cv2.IMWRITE_JPEG_QUALITY, quality]))
        return ok and os.path.exists(path)
    except Exception:
        return False
