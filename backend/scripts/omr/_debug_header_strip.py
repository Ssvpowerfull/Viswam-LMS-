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


def strip_pick(header, entries, W, H, rad, dy=0):
    ys = []
    for e in entries:
        _, cy = px_from_norm(e['x'], e['y'], W, H)
        ys.append(cy + dy)
    xs = [px_from_norm(e['x'], e['y'], W, H)[0] for e in entries]
    cx = int(np.median(xs))
    pad_x = max(10, int(round(rad * 0.55)))
    pad_y = max(12, int(round(rad * 0.5)))
    dm = build_darkness_map(header, rad)
    x0, x1 = max(0, cx - pad_x), min(dm.shape[1], cx + pad_x + 1)
    y0, y1 = max(0, int(min(ys) - pad_y)), min(dm.shape[0], int(max(ys) + pad_y + 1))
    strip = dm[y0:y1, x0:x1]
    row_max = strip.max(axis=1)
    my = int(np.argmax(row_max))
    top = float(row_max[my])
    med = float(np.median(strip))
    if top < 85 or top < 1.85 * max(med, 1):
        return None, top, med
    mark_y = y0 + my
    template_ys = [px_from_norm(e['x'], e['y'], W, H)[1] + dy for e in entries]
    label = min((abs(mark_y - y), e['label']) for e, y in zip(entries, template_ys))[1]
    return label, top, med


path = sys.argv[1]
fd, corrected = tempfile.mkstemp(suffix='.jpg')
os.close(fd)
scan(path, 'scripts/omr/omr_template.json', save_corrected_path=corrected, expected_roll_length=2, roll_alignment='right')
t = load_template('scripts/omr/omr_template.json')
W, H = template_size(t)
img = read_image_any(corrected)
header = ink_emphasis_gray(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY))
rad = bubble_radius_px(t) * 0.48
for section in ('program', 'testName'):
    entries = sorted(t[section], key=lambda e: e['y'])
    best = None
    for dy in range(-28, 29, 2):
        label, top, med = strip_pick(header, entries, W, H, rad, dy)
        if label is None:
            continue
        score = top - med
        if best is None or score > best[0]:
            best = (score, dy, label, top)
    print(section, 'best strip', best)
os.remove(corrected)
