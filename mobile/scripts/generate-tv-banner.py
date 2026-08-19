"""Generate Android TV launcher banner + opaque launcher icons.

Play Console TV quality (1080p / xhdpi) expects:
  - drawable-xhdpi/tv_banner.png exactly 320x180, RGB (no alpha)
  - a 512x512 opaque launcher icon (PNG, no alpha / no adaptive XML)
  - the app name visible on the 16:9 banner
"""
from __future__ import annotations

import os
import shutil

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
WORDMARK = os.path.join(ROOT, 'assets', 'skillhour.png')
ICON_SRC = os.path.join(ROOT, 'assets', 'images', 'icon.png')
OUT_DIR = os.path.join(ROOT, 'assets', 'tv')
RES_ROOT = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
STORE_DIR = os.path.join(ROOT, 'store', 'android-tv')

BG = (232, 244, 252)  # #E8F4FC
BG_MID = (255, 255, 255)
ORANGE = (242, 101, 34)
GOLD = (193, 162, 88)
NAVY_ACCENT = (11, 31, 58)
ICON_BG = (255, 255, 255)

# Google's TV checker looks at xhdpi only and wants 320x180 px — not dp-scaled variants.
XHDPI_BANNER = (320, 180)

LAUNCHER_SIZES = {
    'mipmap-mdpi': 48,
    'mipmap-hdpi': 72,
    'mipmap-xhdpi': 512,  # Play TV: "icon with a size of (512px x 512px)" at xhdpi
    'mipmap-xxhdpi': 144,
    'mipmap-xxxhdpi': 512,
}

EXTRA_BANNER_DENSITIES = (
    'drawable-mdpi',
    'drawable-hdpi',
    'drawable-xxhdpi',
    'drawable-xxxhdpi',
)

ADAPTIVE_LEFTOVERS = (
    'ic_launcher_foreground.webp',
    'ic_launcher_monochrome.webp',
    'ic_launcher.webp',
    'ic_launcher_round.webp',
    'ic_launcher.xml',
    'ic_launcher_round.xml',
)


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


def flatten_rgb(img: Image.Image, background: tuple[int, int, int]) -> Image.Image:
    """Drop the alpha channel entirely (RGB). Opaque-but-RGBA still fails some TV checks."""
    rgba = img.convert('RGBA')
    canvas = Image.new('RGB', rgba.size, background)
    canvas.paste(rgba, mask=rgba.split()[3])
    return canvas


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

    for x in range(width):
        t = x / (width - 1)
        color = (
            int(GOLD[0] + (ORANGE[0] - GOLD[0]) * t),
            int(GOLD[1] + (ORANGE[1] - GOLD[1]) * t),
            int(GOLD[2] + (ORANGE[2] - GOLD[2]) * t),
        )
        draw.line([(x, height - 12), (x, height - 1)], fill=color)

    draw.line([(0, 0), (width, 0)], fill=NAVY_ACCENT, width=2)

    wordmark = punch_near_black(Image.open(WORDMARK))
    max_w = int(width * 0.88)
    max_h = int(height * 0.72)
    fitted = wordmark.copy()
    fitted.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
    ox = (width - fitted.width) // 2
    oy = (height - fitted.height) // 2 - 6
    banner.paste(fitted, (ox, oy), fitted)
    return flatten_rgb(banner, BG)


def save_png_rgb(img: Image.Image, dest: str) -> None:
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    img.convert('RGB').save(dest, 'PNG', optimize=True)


def remove_if_exists(path: str) -> None:
    if os.path.isdir(path):
        shutil.rmtree(path)
        print(f'removed dir {path}')
    elif os.path.isfile(path):
        os.remove(path)
        print(f'removed {path}')


def write_banner(master: Image.Image) -> None:
    master_path = os.path.join(OUT_DIR, 'tv_banner.png')
    save_png_rgb(master, master_path)
    print(f'master {master.size} -> {master_path}')

    xhdpi = master.resize(XHDPI_BANNER, Image.Resampling.LANCZOS)
    xhdpi = flatten_rgb(xhdpi, BG)

    for dest in (
        os.path.join(OUT_DIR, 'drawable-xhdpi', 'tv_banner.png'),
        os.path.join(RES_ROOT, 'drawable-xhdpi', 'tv_banner.png'),
        os.path.join(STORE_DIR, 'tv-banner-320x180.png'),
    ):
        save_png_rgb(xhdpi, dest)
        print(f'xhdpi banner {xhdpi.size} -> {dest}')

    for folder in EXTRA_BANNER_DENSITIES:
        remove_if_exists(os.path.join(OUT_DIR, folder, 'tv_banner.png'))
        remove_if_exists(os.path.join(RES_ROOT, folder, 'tv_banner.png'))
        leftover_dir = os.path.join(OUT_DIR, folder)
        if os.path.isdir(leftover_dir) and not os.listdir(leftover_dir):
            os.rmdir(leftover_dir)


def write_launcher_icons() -> None:
    if not os.path.exists(ICON_SRC):
        raise SystemExit(f'Missing launcher artwork: {ICON_SRC}')

    opaque = flatten_rgb(Image.open(ICON_SRC), ICON_BG)
    play_icon = opaque.resize((512, 512), Image.Resampling.LANCZOS)
    play_icon = flatten_rgb(play_icon, ICON_BG)

    for dest in (
        os.path.join(OUT_DIR, 'play-console-icon-512.png'),
        os.path.join(STORE_DIR, 'hi-res-icon-512.png'),
        os.path.join(ROOT, 'assets', 'images', 'play-console-icon-512.png'),
    ):
        save_png_rgb(play_icon, dest)
        print(f'512 icon -> {dest}')

    for folder, size in LAUNCHER_SIZES.items():
        icon = flatten_rgb(opaque.resize((size, size), Image.Resampling.LANCZOS), ICON_BG)
        for name in ('ic_launcher.png', 'ic_launcher_round.png'):
            asset_dest = os.path.join(OUT_DIR, folder, name)
            res_dest = os.path.join(RES_ROOT, folder, name)
            save_png_rgb(icon, asset_dest)
            save_png_rgb(icon, res_dest)
        print(f'{folder} launcher {icon.size}')

        res_dir = os.path.join(RES_ROOT, folder)
        asset_dir = os.path.join(OUT_DIR, folder)
        for leftover in ADAPTIVE_LEFTOVERS:
            remove_if_exists(os.path.join(res_dir, leftover))
            remove_if_exists(os.path.join(asset_dir, leftover))

    remove_if_exists(os.path.join(RES_ROOT, 'mipmap-anydpi-v26'))


def main() -> None:
    if not os.path.exists(WORDMARK):
        raise SystemExit(f'Missing SkillHour wordmark: {WORDMARK}')

    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(STORE_DIR, exist_ok=True)
    write_banner(build_master())
    write_launcher_icons()


if __name__ == '__main__':
    main()
