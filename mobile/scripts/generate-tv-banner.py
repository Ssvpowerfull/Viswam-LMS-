"""Generate Android TV launcher banner + full-bleed launcher icons.

Play Console TV quality (1080p / xhdpi) expects:
  - drawable-xhdpi/tv_banner.png exactly 320x180, RGB (no alpha)
  - a 512x512 opaque launcher icon (PNG, no alpha / no adaptive XML)
  - the app name visible on the 16:9 banner
  - the icon artwork to *fill* the icon square — a logo floating on empty
    margins fails with "Your icon does not fill the entire icon space"

Everything is derived from the artist file `assets/App icon.jpeg`. Its
background (white tile + JPEG-black rounded corners) is stripped so the mark
can be re-composited edge to edge on the brand ground.
"""
from __future__ import annotations

import os
import shutil

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
WORDMARK = os.path.join(ROOT, 'assets', 'skillhour.png')
ART_SRC = os.path.join(ROOT, 'assets', 'App icon.jpeg')
OUT_DIR = os.path.join(ROOT, 'assets', 'tv')
IMAGES_DIR = os.path.join(ROOT, 'assets', 'images')
RES_ROOT = os.path.join(ROOT, 'android', 'app', 'src', 'main', 'res')
STORE_DIR = os.path.join(ROOT, 'store', 'android-tv')

BG = (232, 244, 252)  # #E8F4FC
ORANGE = (242, 101, 34)
GOLD = (193, 162, 88)
NAVY_ACCENT = (11, 31, 58)

# Full-bleed launcher ground. Every pixel is painted, so the Play TV reviewer
# never sees empty margins around the mark.
ICON_BG_TOP = (14, 38, 74)
ICON_BG_BOTTOM = (30, 90, 168)
# Share of the icon square the mark spans on its longest side.
ICON_ART_SCALE = 0.92
# Adaptive-icon foreground keeps the 66% safe zone (circle/squircle masking).
ADAPTIVE_ART_SCALE = 0.62

# Google's TV checker looks at xhdpi only and wants 320x180 px — not dp-scaled variants.
XHDPI_BANNER = (320, 180)
MASTER_BANNER = (1280, 720)
# Wordmark share of the banner. The old 78% read as a sparse banner.
BANNER_ART_WIDTH = 0.94
BANNER_ART_HEIGHT = 0.62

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

_SENTINEL = (255, 0, 255)


def _grow_into_flat_pixels(background: np.ndarray, saturation: np.ndarray) -> np.ndarray:
    """Absorb the grey halo the flood fill leaves behind at the tile edge.

    JPEG ringing puts a thin mid-grey ring between the black corners and the
    white tile that no single flood-fill threshold reaches. Grey and white are
    unsaturated, the mark never is, so growing the background across
    low-saturation pixels clears the ring without eating the artwork. Enclosed
    flat areas (the TV screen, the book pages) are unreachable from the border
    and survive.
    """
    flat = saturation < 22
    while True:
        grown = background.copy()
        grown[1:, :] |= background[:-1, :]
        grown[:-1, :] |= background[1:, :]
        grown[:, 1:] |= background[:, :-1]
        grown[:, :-1] |= background[:, 1:]
        grown &= flat
        grown |= background
        if grown.sum() == background.sum():
            return background
        background = grown


def load_mark() -> Image.Image:
    """Load `assets/App icon.jpeg` as RGBA artwork cropped to its own bounds."""
    if not os.path.exists(ART_SRC):
        raise SystemExit(f'Missing launcher artwork: {ART_SRC}')

    original = Image.open(ART_SRC).convert('RGB')
    width, height = original.size

    filled = original.copy()
    for seed in (
        (0, 0),
        (width - 1, 0),
        (0, height - 1),
        (width - 1, height - 1),
        (2, height // 2),
        (width - 3, height // 2),
        (width // 2, 2),
        (width // 2, height - 3),
    ):
        ImageDraw.floodfill(filled, seed, _SENTINEL, thresh=120)

    filled_px = np.array(filled)
    background = (
        (filled_px[..., 0] == _SENTINEL[0])
        & (filled_px[..., 1] == _SENTINEL[1])
        & (filled_px[..., 2] == _SENTINEL[2])
    )

    original_px = np.array(original).astype(int)
    saturation = original_px.max(axis=2) - original_px.min(axis=2)
    background = _grow_into_flat_pixels(background, saturation)

    alpha = np.where(background, 0, 255).astype('uint8')
    mark = Image.fromarray(np.dstack([np.array(original), alpha]), 'RGBA')
    bbox = mark.split()[3].getbbox()
    if bbox is None:
        raise SystemExit(f'Could not isolate artwork in {ART_SRC}')
    return mark.crop(bbox)


def load_wordmark() -> Image.Image:
    """Load the SkillHour wordmark, punch its black matte, crop to the lettering."""
    if not os.path.exists(WORDMARK):
        raise SystemExit(f'Missing SkillHour wordmark: {WORDMARK}')

    px = np.array(Image.open(WORDMARK).convert('RGBA')).astype(int)
    near_black = (px[..., 0] <= 18) & (px[..., 1] <= 18) & (px[..., 2] <= 18)
    px[..., 3] = np.where(near_black, 0, px[..., 3])
    wordmark = Image.fromarray(px.astype('uint8'), 'RGBA')
    bbox = wordmark.split()[3].getbbox()
    if bbox is None:
        raise SystemExit(f'Could not isolate wordmark in {WORDMARK}')
    return wordmark.crop(bbox)


def contain(img: Image.Image, box_w: int, box_h: int) -> Image.Image:
    scale = min(box_w / img.width, box_h / img.height)
    size = (max(1, round(img.width * scale)), max(1, round(img.height * scale)))
    return img.resize(size, Image.Resampling.LANCZOS)


def vertical_gradient(size: int, top: tuple[int, int, int], bottom: tuple[int, int, int]):
    ramp = np.linspace(0.0, 1.0, size).reshape(size, 1, 1)
    field = np.array(top).reshape(1, 1, 3) + (
        np.array(bottom).reshape(1, 1, 3) - np.array(top).reshape(1, 1, 3)
    ) * ramp
    return Image.fromarray(np.repeat(field, size, axis=1).astype('uint8'), 'RGB')


def flatten_rgb(img: Image.Image, background: tuple[int, int, int]) -> Image.Image:
    """Drop the alpha channel entirely (RGB). Opaque-but-RGBA still fails some TV checks."""
    rgba = img.convert('RGBA')
    canvas = Image.new('RGB', rgba.size, background)
    canvas.paste(rgba, mask=rgba.split()[3])
    return canvas


def build_launcher_icon(mark: Image.Image, size: int) -> Image.Image:
    """Full-bleed square: brand gradient ground, mark centred at ICON_ART_SCALE."""
    canvas = vertical_gradient(size, ICON_BG_TOP, ICON_BG_BOTTOM)
    box = max(1, round(size * ICON_ART_SCALE))
    fitted = contain(mark, box, box)
    canvas.paste(fitted, ((size - fitted.width) // 2, (size - fitted.height) // 2), fitted)
    return canvas


def build_adaptive_foreground(mark: Image.Image, size: int = 1024) -> Image.Image:
    """Transparent foreground with the 66% safe zone Android's mask needs."""
    canvas = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    box = max(1, round(size * ADAPTIVE_ART_SCALE))
    fitted = contain(mark, box, box)
    canvas.paste(fitted, ((size - fitted.width) // 2, (size - fitted.height) // 2), fitted)
    return canvas


def build_master_banner(wordmark: Image.Image) -> Image.Image:
    """16:9 banner carrying the app name, filling BANNER_ART_WIDTH of the frame."""
    width, height = MASTER_BANNER
    banner = Image.new('RGB', (width, height), BG)
    glow = Image.new('RGB', (width, height), BG)
    ImageDraw.Draw(glow).ellipse(
        (int(width * 0.04), int(height * 0.02), int(width * 0.96), int(height * 0.98)),
        fill=(255, 255, 255),
    )
    banner = Image.blend(banner, glow.filter(ImageFilter.GaussianBlur(140)), 0.7)
    draw = ImageDraw.Draw(banner)

    for x in range(width):
        t = x / (width - 1)
        draw.line(
            [(x, height - 16), (x, height - 1)],
            fill=tuple(int(GOLD[i] + (ORANGE[i] - GOLD[i]) * t) for i in range(3)),
        )
    draw.line([(0, 0), (width, 0)], fill=NAVY_ACCENT, width=3)

    fitted = contain(
        wordmark, int(width * BANNER_ART_WIDTH), int(height * BANNER_ART_HEIGHT)
    )
    banner.paste(
        fitted,
        ((width - fitted.width) // 2, (height - fitted.height) // 2 - 8),
        fitted,
    )
    return flatten_rgb(banner, BG)


def save_png_rgb(img: Image.Image, dest: str) -> None:
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    img.convert('RGB').save(dest, 'PNG', optimize=True)


def save_png_rgba(img: Image.Image, dest: str) -> None:
    """Play Console's hi-res listing icon must be a 32-bit PNG."""
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    img.convert('RGBA').save(dest, 'PNG', optimize=True)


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
    save_png_rgb(master, os.path.join(STORE_DIR, 'tv-banner-1280x720.png'))
    print(f'master {master.size} -> {master_path}')

    xhdpi = flatten_rgb(master.resize(XHDPI_BANNER, Image.Resampling.LANCZOS), BG)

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


def write_launcher_icons(mark: Image.Image) -> None:
    icon_512 = build_launcher_icon(mark, 512)

    # In-app / prebuild sources stay 24-bit RGB — the TV checker rejects alpha.
    for dest in (
        os.path.join(OUT_DIR, 'play-console-icon-512.png'),
        os.path.join(IMAGES_DIR, 'play-console-icon-512.png'),
    ):
        save_png_rgb(icon_512, dest)
        print(f'512 icon -> {dest}')

    # Store listing uploads need 32-bit PNG.
    for dest in (
        os.path.join(STORE_DIR, 'hi-res-icon-512.png'),
        os.path.join(ROOT, 'play-store-icon-512.png'),
    ):
        save_png_rgba(icon_512, dest)
        print(f'512 listing icon -> {dest}')

    save_png_rgb(build_launcher_icon(mark, 1024), os.path.join(IMAGES_DIR, 'icon.png'))
    print(f"1024 icon -> {os.path.join(IMAGES_DIR, 'icon.png')}")

    foreground = os.path.join(IMAGES_DIR, 'android-icon-foreground.png')
    os.makedirs(IMAGES_DIR, exist_ok=True)
    build_adaptive_foreground(mark).save(foreground, 'PNG', optimize=True)
    print(f'adaptive foreground -> {foreground}')

    for folder, size in LAUNCHER_SIZES.items():
        icon = build_launcher_icon(mark, size)
        for name in ('ic_launcher.png', 'ic_launcher_round.png'):
            save_png_rgb(icon, os.path.join(OUT_DIR, folder, name))
            save_png_rgb(icon, os.path.join(RES_ROOT, folder, name))
        print(f'{folder} launcher {icon.size}')

        for leftover in ADAPTIVE_LEFTOVERS:
            remove_if_exists(os.path.join(RES_ROOT, folder, leftover))
            remove_if_exists(os.path.join(OUT_DIR, folder, leftover))

    remove_if_exists(os.path.join(RES_ROOT, 'mipmap-anydpi-v26'))


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(STORE_DIR, exist_ok=True)
    write_banner(build_master_banner(load_wordmark()))
    write_launcher_icons(load_mark())


if __name__ == '__main__':
    main()
