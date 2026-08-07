"""Optional per-stage JPEG dumps for the CAMERA capture pipeline.

Enable with env OMR_DEBUG_DUMP=1. Images land in
  uploads/omr/debug/<stem>/01_raw.jpg …
or a custom directory via OMR_DEBUG_DUMP_DIR.

Upload/gallery scan() never uses this module.
"""

from __future__ import annotations

import os
from typing import Optional

import cv2
import numpy as np

_STAGE_NAMES = {
    1: '01_raw',
    2: '02_edges',
    3: '03_corners',
    4: '04_crop',
    5: '05_perspective',
    6: '06_shadow_removed',
    7: '07_threshold',
    8: '08_cleaned',
    9: '09_bubbles',
    10: '10_rollnumber',
    11: '11_final',
}


def debug_enabled() -> bool:
    return os.environ.get('OMR_DEBUG_DUMP', '').strip().lower() in ('1', 'true', 'yes', 'on')


def make_dump_dir(image_path: str, save_corrected_path: Optional[str] = None) -> Optional[str]:
    if not debug_enabled():
        return None
    custom = os.environ.get('OMR_DEBUG_DUMP_DIR', '').strip()
    if custom:
        root = custom
    elif save_corrected_path:
        root = os.path.join(os.path.dirname(save_corrected_path), '..', 'debug')
    else:
        root = os.path.join(os.path.dirname(os.path.abspath(image_path)), 'omr-debug')
    stem = os.path.splitext(os.path.basename(image_path))[0] or 'scan'
    out = os.path.abspath(os.path.join(root, stem))
    os.makedirs(out, exist_ok=True)
    return out


class StageDumper:
    """Write numbered pipeline stages when debug dumps are enabled."""

    def __init__(self, dump_dir: Optional[str]):
        self.dump_dir = dump_dir

    @property
    def active(self) -> bool:
        return bool(self.dump_dir)

    def save(self, stage: int, image, suffix: str = '', name_override: str = '') -> None:
        if not self.dump_dir or image is None:
            return
        name = name_override or _STAGE_NAMES.get(stage, f'{stage:02d}_stage')
        if suffix:
            name = f'{name}_{suffix}'
        path = os.path.join(self.dump_dir, f'{name}.jpg')
        try:
            out = image
            if isinstance(out, np.ndarray):
                if out.ndim == 2:
                    out = cv2.cvtColor(out, cv2.COLOR_GRAY2BGR)
                elif out.ndim == 3 and out.shape[2] == 4:
                    out = cv2.cvtColor(out, cv2.COLOR_BGRA2BGR)
            cv2.imwrite(path, out, [cv2.IMWRITE_JPEG_QUALITY, 92])
        except Exception:
            pass

    def save_overlay(self, stage: int, base_bgr, draw_fn, suffix: str = '', name_override: str = '') -> None:
        if not self.dump_dir or base_bgr is None:
            return
        try:
            canvas = base_bgr.copy()
            if canvas.ndim == 2:
                canvas = cv2.cvtColor(canvas, cv2.COLOR_GRAY2BGR)
            draw_fn(canvas)
            self.save(stage, canvas, suffix=suffix, name_override=name_override)
        except Exception:
            pass
