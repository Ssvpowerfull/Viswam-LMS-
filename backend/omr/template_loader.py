"""Load OMR template JSON and images (EXIF-aware)."""

from __future__ import annotations

import json
import os

import cv2
import numpy as np

try:
    from PIL import Image, ImageOps

    HAS_PIL = True
except ImportError:
    HAS_PIL = False

try:
    # iPhone gallery uploads are HEIC even when named .jpg
    from pillow_heif import register_heif_opener

    register_heif_opener()
except ImportError:
    pass


def load_template(path: str) -> dict:
    with open(path, 'r', encoding='utf-8') as f:
        template = json.load(f)
    # Feature localization needs the reference render that lives next to
    # the template JSON.
    template['_templateDir'] = os.path.dirname(os.path.abspath(path))
    return template


def read_image_any(path: str):
    """Load an image respecting EXIF orientation (phone photos)."""
    if not path or not os.path.exists(path):
        return None
    if HAS_PIL:
        try:
            with Image.open(path) as im:
                im = ImageOps.exif_transpose(im)
                im = im.convert('RGB')
                arr = np.array(im)
                return cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)
        except Exception:
            pass
    data = np.fromfile(path, dtype=np.uint8)
    return cv2.imdecode(data, cv2.IMREAD_COLOR)


def template_size(template: dict) -> tuple[int, int]:
    return int(template['canonicalWidth']), int(template['canonicalHeight'])


def bubble_radius_px(template: dict) -> float:
    w, h = template_size(template)
    return float(template.get('bubbleRadiusNorm', 0.00668)) * ((w + h) / 2.0)
