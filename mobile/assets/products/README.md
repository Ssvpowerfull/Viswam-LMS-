# Product poster images (mobile dashboard home)

Drop product poster artwork here, then uncomment the matching line in
`mobile/src/lib/product-posters.ts`. They render on the dashboard
"My Programs" / "21st Century Skills" rails. Missing posters fall back to the
gradient + icon automatically.

## Required filenames (one per product)

| Product                              | File name                  |
| ------------------------------------ | -------------------------- |
| EEL (Experiential English Learning)  | `eel.jpg`                  |
| IIT Prime                            | `iit_prime.jpg`            |
| IIT Risers                           | `iit_risers.jpg`           |
| IIT Winners                          | `iit_winners.jpg`          |
| Abacus                               | `abacus.jpg`               |
| Vedic Math                           | `vedic_math.jpg`           |
| Brain Bytes                          | `brain_bytes.jpg`          |
| Financial Literacy & Entrepreneurship| `financial_literacy.jpg`   |
| Reasoning & Aptitude                 | `reasoning_aptitude.jpg`   |

## Image spec (poster tiles)

- **Aspect ratio:** 2 : 3 (portrait).
- **Recommended size:** 600 × 900 px (PNG/JPG/WebP), < ~300 KB.
- The product name + subtitle are drawn as text below the poster, so the
  artwork does not need to contain the title.
