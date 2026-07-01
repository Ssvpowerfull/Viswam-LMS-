# Product poster images (mobile dashboard home)

Drop product poster artwork here, then uncomment the matching line in
`mobile/src/lib/product-posters.ts`. They render on the dashboard
"My Programs" / "21st Century Skills" rails. Missing posters fall back to the
gradient + icon automatically.

## Required filenames (one per product)

| Product                              | File name                  |
| ------------------------------------ | -------------------------- |
| EEL (Experiential English Learning)  | `eel.png`                  |
| IIT Prime                            | `iit_prime.png`            |
| IIT Risers                           | `iit_risers.png`           |
| IIT Winners                          | `iit_winners.png`          |
| Abacus                               | `abacus.png`               |
| Vedic Math                           | `vedic_math.png`           |
| Financial Literacy & Entrepreneurship| `financial_literacy.png`   |
| Reasoning & Aptitude                 | `reasoning_aptitude.png`   |

## Image spec (poster tiles)

- **Aspect ratio:** 2 : 3 (portrait).
- **Recommended size:** 600 × 900 px (PNG/JPG/WebP), < ~300 KB.
- The product name + subtitle are drawn as text below the poster, so the
  artwork does not need to contain the title.
