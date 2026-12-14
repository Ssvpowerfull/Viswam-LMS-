"""Crop listed questions from corrected sheets: python q_montage.py out.png photo:q,q photo:q ..."""
import json, sys, glob
from PIL import Image, ImageDraw
COLS = [(20, 440), (545, 825), (915, 1205), (1290, 1590)]
dest, specs = sys.argv[1], sys.argv[2:]
tiles = []
for spec in specs:
    photo, qs = spec.split(':')
    d = glob.glob(f'omr-baseline/{photo}*')[0]
    im = Image.open(d + '/corrected.jpg'); res = json.load(open(d + '/result.json'))
    for q in map(int, qs.split(',')):
        c, r = (q - 1) // 25, (q - 1) % 25
        y = 753 + r * 56.1
        t = Image.new('RGB', (520, 110), 'white')
        crop = im.crop((COLS[c][0], int(y - 34), COLS[c][1], int(y + 34)))
        t.paste(crop.resize((int(crop.width * 510 / max(crop.width, 1) if crop.width > 510 else crop.width), 68)) if crop.width > 510 else crop.resize((crop.width, 68)), (4, 36))
        ImageDraw.Draw(t).text((4, 4), f"{photo} Q{q} read={res['answers'].get(str(q))}", fill='red')
        tiles.append(t)
cols = 3; rows = (len(tiles) + cols - 1) // cols
s = Image.new('RGB', (cols * 525, rows * 115), 'gray')
for i, t in enumerate(tiles): s.paste(t, ((i % cols) * 525, (i // cols) * 115))
s.save(dest); print(len(tiles))
