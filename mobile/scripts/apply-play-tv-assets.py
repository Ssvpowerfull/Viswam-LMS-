"""Install Play-TV-safe full-bleed banner + icon from SK sources.

Strict Play TV rules we enforce here:
  - drawable-xhdpi/tv_banner.png = exactly 320x180, RGB, true full-bleed (no floating card)
  - mipmap-xhdpi/ic_launcher.png = exactly 512x512, RGB, square, ~96% mark fill, no alpha
  - no adaptive-icon XML / webp leftovers
  - manifest already points at @drawable/tv_banner (do not rename)
"""
from __future__ import annotations

import shutil
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BANNER_SRC = ROOT / 'assets' / 'Sk-app2.jpeg'
ICON_SRC = ROOT / 'assets' / 'logo.jpg'
OUT_DIR = ROOT / 'assets' / 'tv'
RES_ROOT = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'
STORE_DIR = ROOT / 'store' / 'android-tv'
IMAGES = ROOT / 'assets' / 'images'

WHITE = (255, 255, 255)
NAVY = (1, 28, 71)
LAUNCHER_SIZES = {
    'mipmap-mdpi': 48,
    'mipmap-hdpi': 72,
    'mipmap-xhdpi': 512,
    'mipmap-xxhdpi': 144,
    'mipmap-xxxhdpi': 512,
}
ADAPTIVE_LEFTOVERS = (
    'ic_launcher_foreground.webp',
    'ic_launcher_monochrome.webp',
    'ic_launcher.webp',
    'ic_launcher_round.webp',
    'ic_launcher_foreground.png',
    'ic_launcher_monochrome.png',
    'ic_launcher.xml',
    'ic_launcher_round.xml',
    'ic_launcher_background.xml',
)
EXTRA_BANNER_FOLDERS = (
    'drawable-mdpi',
    'drawable-hdpi',
    'drawable-xxhdpi',
    'drawable-xxxhdpi',
    'drawable',
    'drawable-nodpi',
    'drawable-anydpi',
)


def save_rgb(img: Image.Image, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    rgb = img.convert('RGB')
    # Write without alpha channel so Play's opaque-PNG checks pass.
    rgb.save(dest, 'PNG', optimize=True)
    print(f'{dest.relative_to(ROOT)} {rgb.size} {rgb.mode}')


def remove_path(path: Path) -> None:
    if path.is_dir():
        shutil.rmtree(path)
        print(f'removed dir {path.relative_to(ROOT)}')
    elif path.is_file():
        path.unlink()
        print(f'removed {path.relative_to(ROOT)}')


def non_white_bbox(im: Image.Image, thresh: int = 248) -> tuple[int, int, int, int]:
    rgb = im.convert('RGB')
    w, h = rgb.size
    px = rgb.load()
    minx, miny, maxx, maxy = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if r >= thresh and g >= thresh and b >= thresh:
                continue
            minx = min(minx, x)
            miny = min(miny, y)
            maxx = max(maxx, x)
            maxy = max(maxy, y)
    if maxx < 0:
        raise SystemExit('No content found')
    return minx, miny, maxx + 1, maxy + 1


def is_navy(r: int, g: int, b: int) -> bool:
    return r < 55 and g < 95 and b > 60 and (r + g) < 130


def strip_navy_frame(im: Image.Image) -> Image.Image:
    """Cut the decorative rounded navy card border so the mark can go edge-to-edge."""
    rgb = im.convert('RGB')
    w, h = rgb.size
    px = rgb.load()

    def depth(axis: str, reverse: bool = False) -> int:
        limit = h if axis == 'y' else w
        for i in range(limit // 3):
            idx = limit - 1 - i if reverse else i
            navy = 0
            total = w if axis == 'y' else h
            for j in range(total):
                r, g, b = px[j, idx] if axis == 'y' else px[idx, j]
                if is_navy(r, g, b):
                    navy += 1
            if navy / total < 0.28:
                return i
        return 0

    pad = max(
        depth('y', False),
        depth('y', True),
        depth('x', False),
        depth('x', True),
        10,
    ) + 6
    cropped = rgb.crop((pad, pad, w - pad, h - pad))
    print(f'stripped navy frame pad={pad}px -> {cropped.size}')
    return cropped


def make_fullbleed_banner(src: Image.Image) -> Image.Image:
    """Crop past the rounded navy card frame so artwork hits all 4 edges."""
    rgb = src.convert('RGB')
    w, h = rgb.size
    px = rgb.load()

    def border_depth(axis: str, reverse: bool = False) -> int:
        limit = h if axis == 'y' else w
        for i in range(1, 24):
            idx = limit - 1 - i if reverse else i
            navy = 0
            total = w if axis == 'y' else h
            for j in range(total):
                r, g, b = px[j, idx] if axis == 'y' else px[idx, j]
                if is_navy(r, g, b):
                    navy += 1
            if navy / total < 0.15:
                return i
        return 6

    # Cut through the rounded frame; keep most of the bottom brand wave.
    pad_l = border_depth('x', False) + 4
    pad_r = border_depth('x', True) + 4
    pad_t = border_depth('y', False) + 4
    pad_b = max(2, border_depth('y', True) - 1)
    cropped = rgb.crop((pad_l, pad_t, w - pad_r, h - pad_b))
    out = cropped.resize((320, 180), Image.Resampling.LANCZOS).convert('RGB')
    print(f'banner crop pads LTRB=({pad_l},{pad_t},{pad_r},{pad_b}) {cropped.size} -> 320x180')
    return out


def flatten_on_white(src: Image.Image) -> Image.Image:
    """Composite onto opaque white; strip JPEG black letterboxing if present."""
    rgb = src.convert('RGB')
    w, h = rgb.size
    px = rgb.load()
    canvas = Image.new('RGB', (w, h), WHITE)
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if r < 30 and g < 30 and b < 30:
                continue
            canvas.putpixel((x, y), (r, g, b))
    return canvas


def make_fullfill_icon(src: Image.Image, size: int = 512) -> Image.Image:
    """Full-bleed TV launcher icon: logo scaled to 100% on brand-navy canvas."""
    rgb = flatten_on_white(src)
    box = non_white_bbox(rgb, thresh=248)
    logo = rgb.crop(box)
    canvas = Image.new('RGB', (size, size), NAVY)
    fitted = logo.copy()
    fitted.thumbnail((size, size), Image.Resampling.LANCZOS)
    scale = size / max(fitted.width, fitted.height)
    if scale > 1.001:
        fitted = fitted.resize(
            (max(1, int(fitted.width * scale)), max(1, int(fitted.height * scale))),
            Image.Resampling.LANCZOS,
        )
    ox = (size - fitted.width) // 2
    oy = (size - fitted.height) // 2
    canvas.paste(fitted, (ox, oy))
    return canvas


def summarize(path: Path) -> None:
    im = Image.open(path).convert('RGB')
    box = non_white_bbox(im, thresh=248)
    w, h = im.size
    print(
        f'verify {path.name}: {w}x{h} {im.mode} '
        f'fill={(box[2] - box[0]) / w:.3f}x{(box[3] - box[1]) / h:.3f} '
        f'corners={im.getpixel((0, 0))},{im.getpixel((w - 1, 0))},'
        f'{im.getpixel((0, h - 1))},{im.getpixel((w - 1, h - 1))}'
    )


def install_banner() -> None:
    if not BANNER_SRC.exists():
        raise SystemExit(f'Missing {BANNER_SRC}')
    banner = make_fullbleed_banner(Image.open(BANNER_SRC))
    for dest in (
        OUT_DIR / 'drawable-xhdpi' / 'tv_banner.png',
        RES_ROOT / 'drawable-xhdpi' / 'tv_banner.png',
        OUT_DIR / 'tv_banner.png',
        STORE_DIR / 'tv-banner-320x180.png',
    ):
        save_rgb(banner, dest)
    for folder in EXTRA_BANNER_FOLDERS:
        remove_path(RES_ROOT / folder / 'tv_banner.png')
        remove_path(OUT_DIR / folder / 'tv_banner.png')
    summarize(RES_ROOT / 'drawable-xhdpi' / 'tv_banner.png')


def install_icons() -> None:
    if not ICON_SRC.exists():
        raise SystemExit(f'Missing {ICON_SRC}')
    filled = make_fullfill_icon(Image.open(ICON_SRC), 512)

    for dest in (
        OUT_DIR / 'play-console-icon-512.png',
        STORE_DIR / 'hi-res-icon-512.png',
        IMAGES / 'play-console-icon-512.png',
        IMAGES / 'icon.png',
        IMAGES / 'android-icon-foreground.png',
    ):
        save_rgb(filled, dest)

    for folder, size in LAUNCHER_SIZES.items():
        icon = filled.resize((size, size), Image.Resampling.LANCZOS)
        for name in ('ic_launcher.png', 'ic_launcher_round.png'):
            save_rgb(icon, OUT_DIR / folder / name)
            save_rgb(icon, RES_ROOT / folder / name)
        for leftover in ADAPTIVE_LEFTOVERS:
            remove_path(RES_ROOT / folder / leftover)
            remove_path(OUT_DIR / folder / leftover)

    remove_path(RES_ROOT / 'mipmap-anydpi-v26')
    remove_path(RES_ROOT / 'drawable' / 'ic_launcher_background.xml')
    summarize(RES_ROOT / 'mipmap-xhdpi' / 'ic_launcher.png')


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    STORE_DIR.mkdir(parents=True, exist_ok=True)
    install_banner()
    install_icons()
    print('DONE — manifest already uses @drawable/tv_banner on application + MainActivity')


if __name__ == '__main__':
    main()
