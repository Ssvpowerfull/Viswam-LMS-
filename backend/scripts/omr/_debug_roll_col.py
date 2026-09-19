#!/usr/bin/env python3
import os
import sys
import tempfile

import cv2

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, BACKEND)

from omr.bubble_detector import bubble_metrics, ink_emphasis_gray, px_from_norm  # noqa: E402
from omr.scanner import scan  # noqa: E402
from omr.template_loader import bubble_radius_px, load_template, read_image_any, template_size  # noqa: E402

path = sys.argv[1]
col_idx = int(sys.argv[2]) if len(sys.argv) > 2 else -1
fd, corrected = tempfile.mkstemp(suffix='.jpg')
os.close(fd)
scan(path, 'scripts/omr/omr_template.json', save_corrected_path=corrected, expected_roll_length=2, roll_alignment='right')
t = load_template('scripts/omr/omr_template.json')
W, H = template_size(t)
img = read_image_any(corrected)
gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
header = ink_emphasis_gray(gray)
rad = bubble_radius_px(t) * 0.48
positions = sorted(t['rollNumber'], key=lambda p: p['position'])
pos = positions[col_idx]
print('column template position', pos['position'])
for opt in sorted(pos['options'], key=lambda o: int(o['digit'])):
    cx, cy = px_from_norm(opt['x'], opt['y'], W, H)
    best = None
    for dy in range(-32, 33, 2):
        for dx in range(-8, 9, 4):
            fr, d, lc = bubble_metrics(header, cx + dx, cy + dy, rad)
            sc = float(d * (0.65 + 0.35 * lc))
            if best is None or sc > best[0]:
                best = (sc, dx, dy, fr, d, lc)
    print(
        f" digit {opt['digit']} score={best[0]:.1f} offset=({best[1]},{best[2]}) "
        f"dark={best[4]:.1f} fill={best[3]:.3f} lc={best[5]:.2f}"
    )
os.remove(corrected)
