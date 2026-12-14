"""Crop + annotate the Stage 1 screenshots into one close-up per UI finding (UI_FINDINGS_NOT_IN_PDF).

Run: <venv-with-pillow>/bin/python tools/qa/make_ui_evidence.py   (from the repo root)
Boxes are in source-image pixels. Output: docs/screenshots/ui-report/*.png
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SRC = Path("docs/screenshots")
OUT = SRC / "ui-report"
RED = (225, 29, 72)
FONT = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 18)

# name: (source, crop box, [(highlight box, label or None)], scale)
SHOTS = {
    "UI-01a-learning-path-heading": ("HUI-001-before.png", (75, 96, 1291, 248), [((103, 150, 442, 192), None)], 1),
    "UI-01b-subject-card-titles": ("HUI-001-before.png", (76, 911, 879, 1083), [((92, 984, 212, 1010), None), ((503, 984, 579, 1010), None)], 1),
    "UI-01c-tv-header-title": ("AUD-03-before.png", (0, 0, 1300, 101), [((1045, 33, 1190, 70), None)], 1),
    "UI-02a-logo-super-admin": ("HUI-012-before.png", (0, 20, 280, 135), [((22, 35, 148, 64), None)], 2),
    "UI-02b-logo-tv": ("AUD-03-before.png", (30, 20, 470, 85), [((46, 36, 158, 66), None)], 2),
    "UI-02c-logo-correct-on-white": ("HUI-074-before.png", (56, 56, 377, 184), [], 1),
    "UI-03-live-badge-on-failure": ("HUI-012-before.png", (313, 282, 1334, 398), [((1266, 309, 1322, 335), None), ((326, 356, 434, 381), None)], 1),
    "UI-04-tv-error-and-empty": ("AUD-01-before.png", (0, 0, 1000, 240), [((38, 135, 284, 213), None)], 1),
    "UI-05-tv-home-two-tiles": ("AUD-03-before.png", (0, 100, 960, 380), [((43, 203, 912, 357), None)], 1),
    "UI-06-empty-quick-actions": ("HUI-012-before.png", (300, 555, 1345, 700), [((308, 565, 1338, 622), None)], 1),
    "UI-07-ring-label-offcentre": ("HUI-001-before.png", (76, 911, 469, 1000), [((395, 929, 452, 986), None)], 2),
    "UI-08-unnamed-calendar-controls": ("ui-audit-1366_dashboard.png", (260, 660, 535, 692), [((267, 666, 293, 687), None), ((378, 666, 405, 687), None), ((408, 664, 501, 689), None)], 3),
    "UI-09-toast-over-header-375": ("ui-audit-375x812_super-admin_dashboard.png", (0, 0, 375, 170), [((14, 14, 361, 80), None)], 2),
    "UI-11a-green-nav-pill": ("HUI-001-before.png", (474, 10, 816, 58), [((576, 15, 723, 53), None)], 2),
    "UI-11b-green-sidebar-button": ("HUI-012-before.png", (0, 170, 280, 262), [((15, 196, 263, 254), None)], 2),
    "UI-11c-green-text-on-white": ("HUI-001-before.png", (1140, 385, 1275, 435), [((1224, 399, 1258, 421), None)], 3),
    "UI-12-sidebar-labels-10px": ("HUI-012-before.png", (0, 165, 280, 350), [((25, 177, 97, 193), None), ((25, 276, 83, 292), None)], 2),
    "UI-13-heading-skip": ("HUI-001-before.png", (75, 96, 1291, 350), [((103, 150, 442, 192), "h1"), ((94, 302, 312, 326), "h3")], 1),
    "UI-14-footer-contrast": ("HUI-074-before.png", (40, 795, 420, 855), [((54, 826, 310, 845), None)], 2),
    "UI-15-teacher-overview-overlap": ("UI-15-teacher-overview-source.png", (0, 0, 1280, 800),
                                       [((379, 4, 901, 792), "poster"), ((128, 655, 1040, 735), "tiles")], 1),
}


def render(name, src, crop, boxes, scale):
    img = Image.open(SRC / src).convert("RGB").crop(crop)
    if scale != 1:
        img = img.resize((img.width * scale, img.height * scale), Image.LANCZOS)
    draw = ImageDraw.Draw(img)
    x0, y0 = crop[:2]
    for (l, t, r, b), label in boxes:
        box = [(l - x0) * scale, (t - y0) * scale, (r - x0) * scale, (b - y0) * scale]
        draw.rounded_rectangle(box, radius=6, outline=RED, width=4)
        if label:
            tw = draw.textlength(label, font=FONT)
            tag = [box[2] + 6, box[1], box[2] + 18 + tw, box[1] + 26]
            draw.rounded_rectangle(tag, radius=4, fill=RED)
            draw.text((tag[0] + 6, tag[1] + 3), label, font=FONT, fill="white")
    img.save(OUT / f"{name}.png", optimize=True)
    return img.size


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    for name, spec in SHOTS.items():
        src, crop = spec[0], spec[1]
        w, h = Image.open(SRC / src).size
        assert crop[2] <= w and crop[3] <= h, f"{name}: crop {crop} outside {src} {w}x{h}"
        print(name, render(name, *spec))
