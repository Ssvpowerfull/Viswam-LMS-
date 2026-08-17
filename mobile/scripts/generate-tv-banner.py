"""Generate Android TV launcher banner PNGs (16:9) at standard densities.

Uses the official SkillHour wordmark (assets/skillhour.png), not the square
launcher icon. Branding is contain-fitted into a 16:9 canvas — no stretch,
no crop into a black square.
"""
from __future__ import annotations

import os
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
WORDMARK = os.path.join(ROOT, 'assets', 'skillhour.png')
OUT_DIR = os.path.join(ROOT, 'assets', 'tv')
RES_ROOT = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')

# Light field matches splash branding family; keeps blue/orange wordmark readable on TV
BG = (232, 244, 252)  # #E8F4FC
BG_MID = (255, 255, 255)
ORANGE = (242, 101, 34)
GOLD = (193, 162, 88)
NAVY_ACCENT = (11, 31, 58)

# Android TV banner is 320x180 dp, at the xhdpi (2x) reference density.
DENSITIES = {
    'drawable-mdpi': (160, 90),
    'drawable-hdpi': (240, 135),
    'drawable-xhdpi': (320, 180),
    'drawable-xxhdpi': (480, 270),
    'drawable-xxxhdpi': (640, 360),
}


def punch_near_black(img: Image.Image, threshold: int = 18) -> Image.Image:
    """Make near-black pixels transparent so the wordmark sits on the banner field."""
    rgba = img.convert('RGBA')
    pixels = rgba.load()
    width, height = rgba.size
    for y in range(height):
        for x in range(width):
            r, g, b, a = pixels[x, y]
            if r <= threshold and g <= threshold and b <= threshold:
                pixels[x, y] = (r, g, b, 0)
    return rgba


def build_master() -> Image.Image:
    width, height = 1280, 720
    banner = Image.new('RGB', (width, height), BG)
    glow = Image.new('RGB', (width, height), BG)
    ImageDraw.Draw(glow).ellipse(
        (int(width * 0.10), int(height * 0.05), int(width * 0.90), int(height * 0.95)),
        fill=BG_MID,
    )
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    banner = Image.blend(banner, glow, 0.65)
    draw = ImageDraw.Draw(banner)

    # Bottom brand accent (gold -> orange)
    for x in range(width):
        t = x / (width - 1)
        color = (
            int(GOLD[0] + (ORANGE[0] - GOLD[0]) * t),
            int(GOLD[1] + (ORANGE[1] - GOLD[1]) * t),
            int(GOLD[2] + (ORANGE[2] - GOLD[2]) * t),
        )
        draw.line([(x, height - 12), (x, height - 1)], fill=color)

    # Subtle top accent line for finish
    draw.line([(0, 0), (width, 0)], fill=NAVY_ACCENT, width=2)

    wordmark = punch_near_black(Image.open(WORDMARK))
    # Contain-fit with padding so logo + app name stay clear on TV
    max_w = int(width * 0.88)
    max_h = int(height * 0.72)
    fitted = wordmark.copy()
    fitted.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
    ox = (width - fitted.width) // 2
    oy = (height - fitted.height) // 2 - 6
    banner.paste(fitted, (ox, oy), fitted)
    return banner


def main() -> None:
    if not os.path.exists(WORDMARK):
        raise SystemExit(f'Missing SkillHour wordmark: {WORDMARK}')

    os.makedirs(OUT_DIR, exist_ok=True)
    master = build_master()
    master_path = os.path.join(OUT_DIR, 'tv_banner.png')
    master.save(master_path, 'PNG', optimize=True)
    print(f'master {master.size} -> {master_path}')

    for folder, size in DENSITIES.items():
        scaled = master.resize(size, Image.Resampling.LANCZOS)

        # Source-of-truth for Expo prebuild plugin (assets/tv/drawable-*/tv_banner.png)
        asset_dir = os.path.join(OUT_DIR, folder)
        os.makedirs(asset_dir, exist_ok=True)
        asset_dest = os.path.join(asset_dir, 'tv_banner.png')
        scaled.save(asset_dest, 'PNG', optimize=True)

        # Native Android resources packaged into the APK/AAB
        dest_dir = os.path.join(RES_ROOT, folder)
        os.makedirs(dest_dir, exist_ok=True)
        dest = os.path.join(dest_dir, 'tv_banner.png')
        scaled.save(dest, 'PNG', optimize=True)
        print(f'{folder} {scaled.size} ({os.path.getsize(dest)} bytes)')


if __name__ == '__main__':
    main()
