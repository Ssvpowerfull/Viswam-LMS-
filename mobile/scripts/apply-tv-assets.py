"""Apply SkillHour_TV_Assets.zip banners + tighten launcher icon fill."""
from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
TMP = ROOT / '.tmp-tv-assets'
RES = ROOT / 'android' / 'app' / 'src' / 'main' / 'res'
ASSETS_TV = ROOT / 'assets' / 'tv'
IMG = ROOT / 'assets' / 'images'

DENSITIES = {
    'drawable-mdpi': TMP / 'banner' / 'drawable-mdpi' / 'banner.png',
    'drawable-hdpi': TMP / 'banner' / 'drawable-hdpi' / 'banner.png',
    'drawable-xhdpi': TMP / 'banner' / 'drawable-xhdpi' / 'banner.png',
    'drawable-xxhdpi': TMP / 'banner' / 'drawable-xxhdpi' / 'banner.png',
}

# (legacy launcher px, adaptive foreground px) per density bucket
MIPMAP_SIZES = {
    'mipmap-mdpi': (48, 108),
    'mipmap-hdpi': (72, 162),
    'mipmap-xhdpi': (96, 216),
    'mipmap-xxhdpi': (144, 324),
    'mipmap-xxxhdpi': (192, 432),
}

STORE_MARGIN = 0.05
ADAPTIVE_MARGIN = 0.105


def content_bbox(im: Image.Image, bg_thresh: int = 248) -> tuple[int, int, int, int]:
    rgba = im.convert('RGBA')
    w, h = rgba.size
    px = rgba.load()
    minx, miny, maxx, maxy = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a < 12:
                continue
            if r >= bg_thresh and g >= bg_thresh and b >= bg_thresh:
                continue
            minx = min(minx, x)
            miny = min(miny, y)
            maxx = max(maxx, x)
            maxy = max(maxy, y)
    if maxx < 0:
        raise SystemExit('no content found')
    return (minx, miny, maxx + 1, maxy + 1)


def make_filled(
    src: Image.Image,
    size: int,
    margin_ratio: float = 0.05,
    bg: tuple[int, int, int, int] = (255, 255, 255, 255),
) -> Image.Image:
    rgba = src.convert('RGBA')
    cropped = rgba.crop(content_bbox(rgba))
    canvas = Image.new('RGBA', (size, size), bg)
    max_side = int(size * (1 - 2 * margin_ratio))
    fitted = cropped.copy()
    fitted.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    ox = (size - fitted.width) // 2
    oy = (size - fitted.height) // 2
    canvas.paste(fitted, (ox, oy), fitted)
    return canvas


def summarize(path: Path) -> None:
    im = Image.open(path)
    b = content_bbox(im)
    w, h = im.size
    cw, ch = b[2] - b[0], b[3] - b[1]
    print(f'{path.name}: {w}x{h} fill={cw / w:.2f}x{ch / h:.2f} bbox={b}')


def install_banners() -> None:
    for density, src in DENSITIES.items():
        if not src.exists():
            raise SystemExit(f'Missing banner: {src}')
        img = Image.open(src).convert('RGBA')
        for dest_root in (RES, ASSETS_TV):
            dest_dir = dest_root / density
            dest_dir.mkdir(parents=True, exist_ok=True)
            dest = dest_dir / 'tv_banner.png'
            img.save(dest, 'PNG', optimize=True)
            print(f'banner -> {dest} {img.size}')

    ref = TMP / 'tv_banner_reference_960x540.png'
    xxx_src = Image.open(ref if ref.exists() else DENSITIES['drawable-xxhdpi']).convert('RGBA')
    xxx = xxx_src.resize((1280, 720), Image.Resampling.LANCZOS)
    for dest_root in (RES, ASSETS_TV):
        dest_dir = dest_root / 'drawable-xxxhdpi'
        dest_dir.mkdir(parents=True, exist_ok=True)
        dest = dest_dir / 'tv_banner.png'
        xxx.save(dest, 'PNG', optimize=True)
        print(f'banner -> {dest} {xxx.size}')

    ASSETS_TV.mkdir(parents=True, exist_ok=True)
    xxx.save(ASSETS_TV / 'tv_banner.png', 'PNG', optimize=True)


def install_icons() -> None:
    for name in ('icon.png', 'android-icon-foreground.png'):
        p = IMG / name
        bak = IMG / f'{name}.pre-tv-fix.bak.png'
        if p.exists() and not bak.exists():
            Image.open(p).save(bak, 'PNG')

    # Original artwork (pre-fix backup) is the cleanest source; avoids resample stacking.
    backup = IMG / 'icon.png.pre-tv-fix.bak.png'
    src_icon = Image.open(backup if backup.exists() else IMG / 'icon.png')

    # Flat store/legacy icon is never masked, so it stays full-bleed (Play rejected the padded one).
    store_icon = make_filled(src_icon, 1024, margin_ratio=STORE_MARGIN)
    store_icon.save(IMG / 'icon.png', 'PNG', optimize=True)
    make_filled(src_icon, 512, margin_ratio=STORE_MARGIN).save(
        IMG / 'icon-512-play.png', 'PNG', optimize=True
    )

    # Adaptive foreground is circle/squircle-masked, so the star and pixel cluster
    # need to stay inside the safe zone.
    foreground = make_filled(src_icon, 1024, margin_ratio=ADAPTIVE_MARGIN)
    foreground.save(IMG / 'android-icon-foreground.png', 'PNG', optimize=True)

    for path in (IMG / 'icon.png', IMG / 'android-icon-foreground.png', IMG / 'icon-512-play.png'):
        summarize(path)

    install_mipmaps(store_icon, foreground)


def install_mipmaps(store_icon: Image.Image, foreground: Image.Image) -> None:
    for folder, (launcher_px, foreground_px) in MIPMAP_SIZES.items():
        dest_dir = RES / folder
        dest_dir.mkdir(parents=True, exist_ok=True)
        for name, size, src in (
            ('ic_launcher.webp', launcher_px, store_icon),
            ('ic_launcher_round.webp', launcher_px, store_icon),
            ('ic_launcher_foreground.webp', foreground_px, foreground),
        ):
            src.resize((size, size), Image.Resampling.LANCZOS).save(
                dest_dir / name, 'WEBP', quality=90
            )
        print(f'mipmaps -> {folder} launcher={launcher_px} foreground={foreground_px}')


def main() -> None:
    if TMP.exists():
        install_banners()
    else:
        print(f'skipping banners; {TMP} not extracted')
    install_icons()
    print('DONE')


if __name__ == '__main__':
    main()
