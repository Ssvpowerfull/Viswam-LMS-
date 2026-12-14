"""Montage of roll-number boxes from corrected sheets, labelled with the scanner's reading."""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw
out = Path(sys.argv[1]); dest = sys.argv[2]
tiles = []
for d in sorted(p for p in out.iterdir() if p.is_dir()):
    r = json.loads((d / 'result.json').read_text())
    label = f"{d.name[:8]}  read={r.get('rollNumber')}  ok={r.get('ok')}"
    c = d / 'corrected.jpg'
    tile = Image.new('RGB', (440, 300), 'white')
    if c.exists():
        tile.paste(Image.open(c).crop((30, 250, 700, 680)).resize((440, 282)), (0, 18))
    ImageDraw.Draw(tile).text((4, 2), label, fill='red')
    tiles.append(tile)
cols = 4; rows = (len(tiles) + cols - 1) // cols
sheet = Image.new('RGB', (cols * 445, rows * 305), 'gray')
for i, t in enumerate(tiles):
    sheet.paste(t, ((i % cols) * 445, (i // cols) * 305))
sheet.save(dest); print(len(tiles), 'tiles')
