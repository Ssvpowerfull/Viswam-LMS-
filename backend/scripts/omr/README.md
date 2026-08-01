# OMR bubble-sheet scanner

Reads a photographed Viswam Edutech OMR answer sheet (roll number, program,
test name, 100 questions) using OpenCV. Invoked from Node via
`backend/services/omrScanService.js` (spawns this script as a subprocess).

## Files

- `omr_scanner.py` — the scanner. `python omr_scanner.py <image> [--template omr_template.json] [--mode full|quick] [--save-corrected <path>]`, prints one JSON object to stdout. Alignment is two-stage: a coarse document-boundary warp, then verification/refinement against the sheet's 4 printed black registration squares (`cornerMarkers` in the template). If those squares aren't found near their expected canonical position — occluded, sheet not fully in frame, wrong document entirely — the scan hard-fails with `WARP_VERIFICATION_ERROR` ("Warp verification failed — registration marks not at expected positions...") rather than silently reading a misaligned bubble grid.
  - Answer decoding is **winner-take-all** (commercial single-choice): for each question the scanner scores A/B/C/D with fill ratio + darkness + confidence, applies an adaptive threshold, and selects only the highest-confidence bubble. Near-ties within `AMBIGUITY_CONFIDENCE_MARGIN` are flagged Multiple Marked; nothing above threshold is Blank. Incomplete / low-confidence roll numbers and sheets below `MIN_SCAN_CONFIDENCE` are rejected (`ok: false`) — there is no manual roll-number correction path.
  - `--mode quick` runs `quick_check()` instead of the full bubble read: cheap enough (~one document-quad detection + corner search, no 513-bubble sampling) to call roughly once a second from the mobile app's live auto-capture polling loop. Returns `{status, message, stages, overlay, diagnostics, blockingStage}` — each pipeline stage (Lighting, Blur, Document Boundary, Perspective, Corner Detection, Ready) includes pass/fail + detail. The camera debug overlay (bug icon, on by default in `__DEV__`) draws the detected document contour / corner markers and lists which stage is blocking.
  - `--save-corrected <path>` (full mode only) also writes the aligned/perspective-corrected sheet image to disk — stored alongside the original as `OmrSheetResult.correctedImageUrl`.
- `omr_template.json` — calibrated bubble center coordinates (normalized 0..1) plus the 4 corner-marker positions/size, generated once from `omr_template_reference.png` by detecting the sheet's pink bubble outlines and black corner squares. Regenerate only if the printed sheet layout changes.
- `omr_template_reference.png` — canonical blank-sheet render the template was calibrated against (200 DPI).
- `test_omr_scanner.py` — self-contained accuracy tests (no pytest needed): generates synthetic filled sheets, including one composited onto a background with rotation + perspective skew to exercise the document-boundary detection, and asserts the scanner's output matches the known ground truth.

## Running the tests

```bash
pip install -r ../../requirements.txt
python test_omr_scanner.py
```

Expected: `55 passed, 0 failed`, exit code 0.

## Local/dev setup

Needs Python 3.10+ with `opencv-python-headless`, `numpy`, `Pillow` (see
`backend/requirements.txt`). Set `OMR_PYTHON_BIN` (or `PYTHON_BIN`) if the
interpreter isn't `python3`/`python` on PATH.

## Deployment note

`backend/Dockerfile` installs Python + these deps into a venv at
`/opt/omr-venv` on a Debian-based (`node:20-bookworm-slim`) image — switched
from the previous `node:20-alpine`, because `opencv-python-headless` needs
prebuilt wheels that alpine's musl libc doesn't reliably get. **This Docker
build has not been run/verified** (no Docker available in the environment
this was built in) — build and run it once before relying on it in
production:

```bash
docker build -t viswam-backend ./backend
docker run --rm viswam-backend node -e "require('child_process').execFileSync(process.env.OMR_PYTHON_BIN,['--version'],{stdio:'inherit'})"
```

If the scanner script or template is missing, or the Python subprocess
fails to start, `omrScanService.scanOmrSheet()` returns
`{ ok: false, error }` instead of throwing — sheet submission always falls
back to manual entry rather than hard-failing.
