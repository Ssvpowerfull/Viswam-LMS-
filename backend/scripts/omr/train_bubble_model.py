"""Train the bubble-state classifier on synthetic sheets with known truth.

Generates sheets from the template reference with realistic mark variation
(size, offset, intensity, partial fills), degrades them like phone photos
(perspective, shadow, dim, blur, noise, JPEG), extracts labelled bubble
patches with simulated alignment jitter, and trains a RandomForest.

Model saved to omr/models/bubble_clf.joblib. Used by omr/ml_bubble.py as a
second opinion on UNCERTAIN bubbles only — never overrides confident reads.

Run:  py -3.14 train_bubble_model.py
"""

import json
import os
import sys

import cv2
import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.abspath(os.path.join(HERE, '..', '..')))

TEMPLATE_PATH = os.path.join(HERE, 'omr_template.json')
REFERENCE_PATH = os.path.join(HERE, 'omr_template_reference.png')
MODEL_DIR = os.path.abspath(os.path.join(HERE, '..', '..', 'omr', 'models'))
MODEL_PATH = os.path.join(MODEL_DIR, 'bubble_clf.joblib')

PATCH = 28          # extracted patch side (px, canonical scale)
N_SHEETS = 120
SEED = 7

rng = np.random.default_rng(SEED)


def load_template():
    with open(TEMPLATE_PATH, 'r', encoding='utf-8') as f:
        return json.load(f)


def bubble_points(template):
    W, H = template['canonicalWidth'], template['canonicalHeight']
    pts = []
    for pos in template['rollNumber']:
        for opt in pos['options']:
            pts.append((opt['x'] * W, opt['y'] * H, ('roll', pos['position'], str(opt['digit']))))
    for sec in ('program', 'testName'):
        for p in template[sec]:
            pts.append((p['x'] * W, p['y'] * H, (sec, 0, p['label'])))
    for q in template['questions']:
        for opt in q['options']:
            pts.append((opt['x'] * W, opt['y'] * H, ('q', q['number'], opt['label'])))
    return pts


def synth_sheet(template, base):
    """Random marks with realistic variation. Returns (img, filled_set)."""
    img = base.copy()
    W, H = template['canonicalWidth'], template['canonicalHeight']
    radius = template['bubbleRadiusNorm'] * ((W + H) / 2.0)
    filled = set()

    def mark(x, y, key):
        # Real students: ~40% make SMALL DOTS instead of filling (seen on
        # the 31 real classroom sheets) — train on both styles.
        style = rng.random()
        if style < 0.4:
            r = radius * rng.uniform(0.22, 0.5)   # dot
        else:
            r = radius * rng.uniform(0.55, 1.05)  # proper fill
        ox, oy = rng.normal(0, 2.2, 2)
        shade = int(rng.uniform(15, 110))
        cv2.circle(img, (int(x + ox), int(y + oy)), max(2, int(r)), (shade,) * 3, -1, cv2.LINE_AA)
        if rng.random() < 0.15:  # scribbly double stroke
            cv2.circle(img, (int(x + ox + rng.normal(0, 2)), int(y + oy + rng.normal(0, 2))),
                       max(2, int(r * 0.7)), (shade,) * 3, -1, cv2.LINE_AA)
        filled.add(key)

    pts = bubble_points(template)
    by_group: dict = {}
    for x, y, (sec, gid, label) in pts:
        by_group.setdefault((sec, gid), []).append((x, y, label))

    for (sec, gid), opts in by_group.items():
        if sec == 'roll':
            x, y, label = opts[int(rng.integers(0, len(opts)))]
            mark(x, y, (sec, gid, label))
        elif sec in ('program', 'testName'):
            if rng.random() < 0.9:
                x, y, label = opts[int(rng.integers(0, len(opts)))]
                mark(x, y, (sec, gid, label))
        else:  # question: 85% answered, rare multi-mark
            roll = rng.random()
            if roll < 0.85:
                x, y, label = opts[int(rng.integers(0, len(opts)))]
                mark(x, y, (sec, gid, label))
                if rng.random() < 0.04:
                    x2, y2, l2 = opts[int(rng.integers(0, len(opts)))]
                    if l2 != label:
                        mark(x2, y2, (sec, gid, l2))
    return img, filled


def degrade(img):
    """Phone-photo realism on the canonical frame (no geometry change beyond
    jitter — alignment error is simulated at patch extraction)."""
    out = img.astype(np.float32)
    h, w = out.shape[:2]
    # global dim + shadow gradient
    dim = rng.uniform(0.55, 1.0)
    gx = np.linspace(rng.uniform(0.6, 1.0), 1.0, w, dtype=np.float32)
    gy = np.linspace(1.0, rng.uniform(0.6, 1.0), h, dtype=np.float32)
    out *= dim * np.outer(gy, gx)[..., None]
    # blue-ink tint on marks sometimes: shift dark pixels toward blue
    if rng.random() < 0.5:
        dark = out.mean(axis=2) < 120
        out[..., 2][dark] *= rng.uniform(0.55, 0.85)   # red down
        out[..., 1][dark] *= rng.uniform(0.7, 0.95)    # green down
    out = np.clip(out + rng.normal(0, rng.uniform(2, 9), out.shape), 0, 255).astype(np.uint8)
    k = int(rng.choice([1, 1, 3, 3, 5]))
    if k > 1:
        out = cv2.GaussianBlur(out, (k, k), 0)
    q = int(rng.uniform(55, 95))
    ok, enc = cv2.imencode('.jpg', out, [cv2.IMWRITE_JPEG_QUALITY, q])
    return cv2.imdecode(enc, cv2.IMREAD_COLOR)


def ink_plane(bgr):
    b, g, r = cv2.split(bgr)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    return np.minimum(gray, r)


def extract_patch(gray, x, y):
    """PATCH x PATCH crop around (x,y) with simulated alignment jitter,
    normalized to local paper brightness."""
    jx, jy = rng.normal(0, 3.0, 2)  # alignment error the model must tolerate
    cx, cy = int(round(x + jx)), int(round(y + jy))
    half = PATCH // 2
    hgt, wid = gray.shape[:2]
    if cx - half < 0 or cy - half < 0 or cx + half >= wid or cy + half >= hgt:
        return None
    p = gray[cy - half:cy + half, cx - half:cx + half].astype(np.float32)
    paper = float(np.percentile(p, 90))
    p = np.clip(p / max(paper, 1.0), 0.0, 1.3)
    return p


def features(patch):
    small = cv2.resize(patch, (14, 14), interpolation=cv2.INTER_AREA).ravel()
    center = patch[8:20, 8:20]
    stats = np.array([
        patch.mean(), patch.min(), center.mean(), center.min(),
        float((center < 0.6).mean()), float((patch < 0.6).mean()),
    ], np.float32)
    return np.concatenate([small, stats])


def main():
    template = load_template()
    base = cv2.imread(REFERENCE_PATH)
    if base is None:
        print('reference render missing'); sys.exit(1)
    pts = bubble_points(template)

    X, Y = [], []
    for si in range(N_SHEETS):
        sheet, filled = synth_sheet(template, base)
        photo = degrade(sheet)
        gray = ink_plane(photo)
        for x, y, key in pts:
            # subsample empties to balance classes
            is_filled = key in filled
            if not is_filled and rng.random() > 0.45:
                continue
            patch = extract_patch(gray, x, y)
            if patch is None:
                continue
            X.append(features(patch))
            Y.append(1 if is_filled else 0)
        if (si + 1) % 20 == 0:
            print(f'  sheets {si + 1}/{N_SHEETS}  patches={len(X)}')

    X = np.array(X, np.float32)
    Y = np.array(Y, np.int32)
    print(f'dataset: {len(X)} patches | filled={int(Y.sum())} empty={int((1 - Y).sum())}')

    Xtr, Xte, Ytr, Yte = train_test_split(X, Y, test_size=0.2, random_state=SEED, stratify=Y)
    clf = RandomForestClassifier(
        n_estimators=250, max_depth=None, min_samples_leaf=2, n_jobs=-1, random_state=SEED
    )
    clf.fit(Xtr, Ytr)
    acc = clf.score(Xte, Yte)
    proba = clf.predict_proba(Xte)[:, 1]
    conf_correct = ((proba > 0.85) & (Yte == 1)) | ((proba < 0.15) & (Yte == 0))
    confident = (proba > 0.85) | (proba < 0.15)
    print(f'held-out accuracy: {acc:.4f}')
    print(f'confident predictions: {confident.mean():.3f} of test, accuracy {conf_correct.sum() / max(confident.sum(), 1):.4f}')

    os.makedirs(MODEL_DIR, exist_ok=True)
    joblib.dump({'model': clf, 'patch': PATCH, 'version': 1}, MODEL_PATH, compress=3)
    print('saved:', MODEL_PATH)


if __name__ == '__main__':
    main()
