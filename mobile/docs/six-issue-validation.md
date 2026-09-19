# App fixes — 12 September 2026

Implemented in source:

- Home carousel and playback overlays use explicit absolute positioning; the installed React Native version no longer provides absoluteFillObject.
- My Programs merges the authorized assignment scope with the content feed, deduplicates catalog aliases, and preserves programs with no content. Logos use a 100 × 68 contain frame.
- Video chrome restores title, seek timeline and playback controls. Cast stays visible and opens the native picker or connection help.
- Student rankings compare total, Mathematics, Physics, Chemistry and Biology. Complete ties share competition ranks (1, 1, 3), including school/class/section and combined reports.
- Camera requests have deadlines and failed sessions remount. Late photos are cleaned up. Preview captures preserve orientation and run less frequently; final stills retain full quality.
- Live OMR detection verifies the printed grid and supplies replacement-sheet signatures. Complete page contours take precedence over clipped/background shapes. Manual capture remains available.

Validation:

- Android JavaScript export succeeded with Expo (`--no-bytecode`, two workers).
- 62 Python OMR tests passed, including full-row reading and real-photo fixtures.
- Ranking controller tests, 13 mobile scanner cases, batch queue tests, camera deadline tests and TV display tests passed.
- One WhatsApp photo matched 100/100 rows against assistant visual transcription, not user-certified ground truth.
- Full-project TypeScript validation still reports existing errors outside these fixes; it is not a clean project-wide check.

No new installable APK was produced or published for these changes. Backend ranking and live-detection changes also need deployment. Infinix, Vivo T1 5G, Samsung Galaxy F05 and physical TV casting have not been verified on hardware in this workspace.
