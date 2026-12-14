# Product poster images (school dashboard home)

**There is no in-app “change photo” screen yet.** Posters are added by dropping
image files in this folder (then rebuild/redeploy web or EXE). The mobile app
loads the same files from your deployed website (`/products/*.png`).

Drop product poster artwork in this folder. They show automatically on the
dashboard "My Programs" / "21st Century Skills" rails (mobile app, EXE + web).
If a file is missing, the tile falls back to the colored gradient + icon.

## Required filenames (one per product)

| Product                              | File name                  |
| ------------------------------------ | -------------------------- |
| EEL (Experiential English Learning)  | `eel.png`                  |
| IIT Prime                            | `iit_prime.png`            |
| IIT Risers                           | `iit_risers.png`           |
| IIT Winners                          | `iit_winners.png`          |
| Abacus                               | `abacus.png`               |
| Vedic Math                           | `vedic_math.png`           |
| Mathematics Workbook — Grade 6       | `math_workbook_g6.png`     |
| Science Textbook — Grade 7           | `science_textbook_g7.png`  |
| Abacus Level 1 Book                  | `abacus_level1.png`        |
| English Reader — Grade 5             | `english_reader_g5.png`    |
| Financial Literacy & Entrepreneurship| `financial_literacy.png`   |
| Reasoning & Aptitude                 | `reasoning_aptitude.png`   |

## Image spec (poster tiles)

- **Aspect ratio:** 2 : 3 (portrait, movie-poster style).
- **Recommended size:** 600 × 900 px (or larger at the same ratio, e.g. 800 × 1200).
  This is ~3× the on-screen size so it stays crisp on high-DPI / 4K displays.
- **Format:** PNG (preferred) or high-quality JPG. WebP is fine too.
- **File size:** keep under ~300 KB each.
- **Safe area:** the product name + subtitle are drawn as text *below* the
  poster automatically, so the artwork does NOT need to contain the title.
  A subtle dark gradient sits at the bottom edge of the tile.
