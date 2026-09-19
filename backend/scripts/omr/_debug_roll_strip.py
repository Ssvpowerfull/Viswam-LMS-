#!/usr/bin/env python3
import os
import sys
import tempfile

import cv2
import numpy as np

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, BACKEND)

from omr.bubble_detector import build_darkness_map, ink_emphasis_gray, px_from_norm  # noqa: E402
from omr.scanner import scan  # noqa: E402
from omr.template_loader import bubble_radius_px, load_template, read_image_any, template_size  # noqa: E402

path = sys.argv[1]
col_idx = int(sys.argv[2])
fd, corrected = tempfile.mkstemp(suffix='.jpg')
os.close(fd)
scan(path, 'scripts/omr/omr_template.json', save_corrected_path=corrected, expected_roll_length=2, roll_alignment='right')
t = load_template('scripts/omr/omr_template.json')
W, H = template_size(t)
img = read_image_any(corrected)
gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
header = ink_emphasis_gray(gray)
rad = bubble_radius_px(t) * 0.48
dm = build_darkness_map(header, rad)
pos = sorted(t['rollNumber'], key=lambda p: p['position'])[col_idx]
opts = sorted(pos['options'], key=lambda o: int(o['digit']))
centers = [px_from_norm(o['x'], o['y'], W, H) for o in opts]
ys = [c[1] for c in centers]
cx = int(np.median([c[0] for c in centers]))
x0, x1 = max(0, cx - 14), min(dm.shape[1], cx + 15)
y0, y1 = max(0, min(ys) - 14), min(dm.shape[0], max(ys) + 15)
strip = dm[y0:y1, x0:x1]
row_max = strip.max(axis=1)
peaks = sorted(enumerate(row_max), key=lambda t: -float(t[1]))[:5]
print('col', pos['position'], 'strip peaks (y, dark):')
for my, val in peaks:
    mark_y = y0 + my
    label = min((abs(mark_y - cy), str(o['digit'])) for o, (_, cy) in zip(opts, centers))[1]
    print(f'  y={mark_y} dark={float(val):.1f} -> digit {label}')
os.remove(corrected)
