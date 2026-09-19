#!/usr/bin/env python3
import os
import sys
import tempfile

import cv2

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, BACKEND)

from omr.bubble_detector import _metrics_at, ink_emphasis_gray, px_from_norm  # noqa: E402
from omr.confidence import pick_header_single  # noqa: E402
from omr.scanner import scan  # noqa: E402
from omr.template_loader import bubble_radius_px, load_template, read_image_any, template_size  # noqa: E402


def score_header_block(header, template, section, search=18):
    W, H = template_size(template)
    rad = bubble_radius_px(template) * 0.48
    opts = []
    for p in template[section]:
        cx, cy = px_from_norm(p['x'], p['y'], W, H)
        best = None
        for dy in range(-search, search + 1, 3):
            for dx in range(-search, search + 1, 3):
                fr, d, lc = _metrics_at(header, cx + dx, cy + dy, rad)
                sc = float(d * (0.65 + 0.35 * lc))
                if best is None or sc > best[0]:
                    best = (sc, dx, dy)
        opts.append((p['label'], best[0], best[1], best[2]))
    return opts


path = sys.argv[1]
fd, corrected = tempfile.mkstemp(suffix='.jpg')
os.close(fd)
scan(path, 'scripts/omr/omr_template.json', save_corrected_path=corrected, expected_roll_length=2, roll_alignment='right')
t = load_template('scripts/omr/omr_template.json')
img = read_image_any(corrected)
gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
header = ink_emphasis_gray(gray)
for section in ('program', 'testName'):
    opts = score_header_block(header, t, section)
    opts_sorted = sorted(opts, key=lambda x: -x[1])
    print('\n', section, 'top:')
    for row in opts_sorted[:4]:
        label, sc, dx, dy = row
        print(f'  {label:12} score={sc:6.1f} offset=({dx},{dy})')
    ranked = [(a, b) for a, b, _, _ in opts]
    label, conf, amb = pick_header_single(ranked, 70.0)
    print(' pick_header_single thr70 ->', label, 'amb', amb)
    label2, conf2, amb2 = pick_header_single(ranked, 45.0)
    print(' pick_header_single thr45 ->', label2, 'amb', amb2)
os.remove(corrected)
