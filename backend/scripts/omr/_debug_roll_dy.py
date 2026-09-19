#!/usr/bin/env python3
import os
import sys
import tempfile

import cv2

BACKEND = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
sys.path.insert(0, BACKEND)

from omr.bubble_detector import _metrics_at, px_from_norm  # noqa: E402
from omr.confidence import finalize_roll_number  # noqa: E402
from omr.constants import MIN_ROLL_CONFIDENCE  # noqa: E402
from omr.scanner import scan  # noqa: E402
from omr.template_loader import bubble_radius_px, load_template, read_image_any, template_size  # noqa: E402

path = sys.argv[1]
fd, corrected = tempfile.mkstemp(suffix='.jpg')
os.close(fd)
scan(path, 'scripts/omr/omr_template.json', save_corrected_path=corrected, expected_roll_length=2, roll_alignment='right')
t = load_template('scripts/omr/omr_template.json')
W, H = template_size(t)
img = read_image_any(corrected)
gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
from omr.bubble_detector import ink_emphasis_gray  # noqa: E402

header = ink_emphasis_gray(gray)
rad = bubble_radius_px(t) * 0.48
positions = sorted(t['rollNumber'], key=lambda p: p['position'])[-2:]


def pick_short(opts):
    ranked = sorted(opts, key=lambda t: -t[1])
    top_label, top_score = ranked[0]
    second = ranked[1][1] if len(ranked) > 1 else 0.0
    if top_score < 45:
        return None, 0.0, 0.0
    margin = top_score - second
    return top_label, margin, top_score


best = None
for dy in range(-40, 41, 2):
    digits, margins = [], []
    for pos in positions:
        opts = []
        for opt in pos['options']:
            cx, cy = px_from_norm(opt['x'], opt['y'], W, H)
            fr, d, lc = _metrics_at(header, cx, cy + dy, rad)
            opts.append((str(opt['digit']), float(d * (0.65 + 0.35 * lc))))
        label, margin, top = pick_short(opts)
        digits.append(label or '?')
        margins.append(margin)
    confs = [min(1.0, m / 80.0) for m in margins]
    info = finalize_roll_number(
        [d if d != '?' else '_' for d in digits],
        confs,
        [],
        MIN_ROLL_CONFIDENCE,
    )
    if not info.get('complete'):
        continue
    score = min(margins) + 0.01 * sum(margins)
    row = (score, dy, ''.join(digits), margins)
    if best is None or row[0] > best[0]:
        best = row

print('best', best)
print('top5:')
rows = []
for dy in range(-40, 41, 2):
    digits, margins = [], []
    for pos in positions:
        opts = []
        for opt in pos['options']:
            cx, cy = px_from_norm(opt['x'], opt['y'], W, H)
            fr, d, lc = _metrics_at(header, cx, cy + dy, rad)
            opts.append((str(opt['digit']), float(d * (0.65 + 0.35 * lc))))
        label, margin, _ = pick_short(opts)
        digits.append(label or '?')
        margins.append(margin)
    confs = [min(1.0, m / 80.0) for m in margins]
    info = finalize_roll_number(
        [d if d != '?' else '_' for d in digits], confs, [], MIN_ROLL_CONFIDENCE
    )
    if info.get('complete'):
        rows.append((min(margins), dy, ''.join(digits)))
rows.sort(reverse=True)
for r in rows[:8]:
    print(r)
os.remove(corrected)
