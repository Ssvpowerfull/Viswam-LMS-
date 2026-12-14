"""OMR robustness on controlled variants of one reference sheet (production QA, section 5).

Variants are SYNTHETIC edits of photo 03 (80/80 reference): rotations, resize, compression, dark, glare,
cropped corner, unreadable input, and per-bubble edits on the straightened sheet (blank row, faint mark,
erased mark, added second fill). They are not independent camera captures.
Usage: <venv python> -I tools/qa/omr_variants.py <photo> <reference.json> <out_dir>
"""
import json, os, sys, time
import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, 'backend'))
from omr.scanner import scan  # noqa: E402

photo, ref_path, out = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out, exist_ok=True)
ref = json.load(open(ref_path))
ans = ref['answers']
REF = {str(q): sorted(ans[str(q)] if isinstance(ans, dict) else ans[q - 1]) for q in range(1, 81)}
REF = {q: (v if isinstance(v, list) else [v]) for q, v in REF.items()}
TEMPLATE = os.path.join(ROOT, 'backend/scripts/omr/omr_template.json')

raw = cv2.imread(photo)
h, w = raw.shape[:2]

def jpeg(img, q):
    ok, buf = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, q])
    return cv2.imdecode(buf, cv2.IMREAD_COLOR)

def glare(img):
    g = img.astype(np.float32)
    yy, xx = np.mgrid[0:h, 0:w]
    blob = np.exp(-(((xx - w * 0.55) / (w * 0.12)) ** 2 + ((yy - h * 0.6) / (h * 0.10)) ** 2))
    return np.clip(g + 200 * blob[..., None], 0, 255).astype(np.uint8)

def crop_corner(img):
    c = img.copy()
    c[: int(h * 0.14), : int(w * 0.14)] = 255
    return c

variants = {
    'original': raw,
    'rotated 90°': cv2.rotate(raw, cv2.ROTATE_90_CLOCKWISE),
    'rotated 180°': cv2.rotate(raw, cv2.ROTATE_180),
    'rotated 270°': cv2.rotate(raw, cv2.ROTATE_90_COUNTERCLOCKWISE),
    'resized to 50%': cv2.resize(raw, (w // 2, h // 2), interpolation=cv2.INTER_AREA),
    'resized to 35%': cv2.resize(raw, (int(w * 0.35), int(h * 0.35)), interpolation=cv2.INTER_AREA),
    'JPEG quality 15': jpeg(raw, 15),
    'dark (poor light)': np.clip(((raw / 255.0) ** 2.2) * 255 * 0.55, 0, 255).astype(np.uint8),
    'glare patch': glare(raw),
    'cropped corner': crop_corner(raw),
    'unreadable (blank grey)': np.full_like(raw, 128),
    'unreadable (noise)': np.random.default_rng(7).integers(0, 255, raw.shape, dtype=np.uint8),
}

# Per-bubble edits on the straightened sheet from a clean scan.
corrected_path = os.path.join(out, 'corrected-original.jpg')
scan(photo, TEMPLATE, save_corrected_path=corrected_path, expected_total_questions=80)
corr = cv2.imread(corrected_path)
COLS = [(20, 440), (545, 825), (915, 1205), (1290, 1590)]

def bubbles(q):
    """Centres of the four bubbles of question q on the corrected sheet (left to right), or None."""
    c, r = (q - 1) // 25, (q - 1) % 25
    y = int(753 + r * 56.1)
    x0, x1 = COLS[c]
    band = cv2.cvtColor(corr[y - 28:y + 28, x0:x1], cv2.COLOR_BGR2GRAY)
    circles = cv2.HoughCircles(cv2.medianBlur(band, 3), cv2.HOUGH_GRADIENT, dp=1, minDist=30,
                               param1=80, param2=14, minRadius=9, maxRadius=18)
    if circles is None:
        return None
    pts = sorted([(int(cx) + x0, int(cy) + y - 28, int(rr)) for cx, cy, rr in circles[0]], key=lambda p: p[0])
    pts = [p for p in pts if abs(p[1] - y) < 14]
    return pts[-4:] if len(pts) >= 4 else None

LET = 'ABCD'
def edited(name, edits):
    img = corr.copy()
    done = []
    for q, op in edits:
        b = bubbles(q)
        if not b:
            continue
        filled = LET.index(REF[str(q)][0])
        if op == 'blank':            # erase the answer completely
            cx, cy, rr = b[filled]; cv2.circle(img, (cx, cy), rr - 2, (255, 255, 255), -1)
        elif op == 'erased':         # rubbed out: grey smudge left behind
            cx, cy, rr = b[filled]; cv2.circle(img, (cx, cy), rr - 2, (200, 200, 205), -1)
        elif op == 'faint':          # answer moved to a light pencil mark on another option
            cx, cy, rr = b[filled]; cv2.circle(img, (cx, cy), rr - 2, (255, 255, 255), -1)
            other = (filled + 1) % 4; ox, oy, orr = b[other]; cv2.circle(img, (ox, oy), orr - 3, (165, 160, 160), -1)
        elif op == 'double':         # accidental second solid fill
            other = (filled + 2) % 4; ox, oy, orr = b[other]; cv2.circle(img, (ox, oy), orr - 2, (60, 30, 20), -1)
        done.append((q, op))
    variants[name] = img
    return done

edits_done = {
    'blank rows (Q5, Q30)': edited('blank rows (Q5, Q30)', [(5, 'blank'), (30, 'blank')]),
    'erased marks (Q12, Q40)': edited('erased marks (Q12, Q40)', [(12, 'erased'), (40, 'erased')]),
    'faint marks (Q20, Q55)': edited('faint marks (Q20, Q55)', [(20, 'faint'), (55, 'faint')]),
    'double fills (Q8, Q66)': edited('double fills (Q8, Q66)', [(8, 'double'), (66, 'double')]),
}

rows = []
for name, img in variants.items():
    path = os.path.join(out, name.replace(' ', '_').replace('%', 'pct').replace('°', 'deg').replace('(', '').replace(')', '').replace(',', '') + '.jpg')
    cv2.imwrite(path, img)
    t = time.perf_counter()
    try:
        r = scan(path, TEMPLATE, expected_total_questions=80)
    except Exception as exc:  # recorded, not hidden: an exception is a result
        r = {'ok': False, 'error': str(exc)}
    secs = round(time.perf_counter() - t, 2)
    a = r.get('answers') or {}
    match = sum(1 for q in REF if sorted(a.get(q) or []) == REF[q])
    missed = [int(q) for q in REF if not a.get(q)]
    wrong = [int(q) for q in REF if a.get(q) and sorted(a[q]) != REF[q]]
    extra = [q for q in map(str, range(81, 101)) if a.get(q)]
    rows.append(dict(variant=name, ok=bool(r.get('ok')), error=r.get('error'), roll=r.get('rollNumber'),
                     rollComplete=r.get('rollNumberComplete'), match=match, missed=missed, wrong=wrong,
                     falsePositives=extra, uncertain=r.get('uncertain') or [], multi=r.get('multiMarkedQuestions') or [],
                     confidence=r.get('scanConfidence'), seconds=secs, edits=edits_done.get(name)))
json.dump(rows, open(os.path.join(out, 'variants.json'), 'w'), indent=1)
for x in rows:
    print(f"{x['variant']:<26} ok={x['ok']!s:<5} roll={x['roll']!s:<4} match={x['match']:>2}/80 missed={x['missed']} wrong={x['wrong']} "
          f"uncertain={x['uncertain']} multi={x['multi']} conf={x['confidence']} {x['seconds']}s" + (f" err={str(x['error'])[:60]}" if x['error'] else ''))
