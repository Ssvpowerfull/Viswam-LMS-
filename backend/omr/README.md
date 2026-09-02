# OMR engine (OpenCV, offline)

## Photo-validation updates (2026-09-02)

The active `scanner.scan()` path verifies header fields using
`roll_grid.py`: the full printed 10-by-10 circle grid anchors roll digits;
program and test-name circle columns are checked independently. The measured
bubble rows are authoritative, **not handwriting or fixture filenames**.
Leading zeros are preserved. Missing geometry or multiple digit marks require
review instead of choosing an identity through a wide dark-pixel search.

Sparse orientation matches no longer end the rotation search immediately.
Each scan resets OpenCV's RNG so prior requests cannot alter its RANSAC fit.
Answer shape checks measure actual ink and core coverage inside a contour:
a hollow printed ring is not a filled answer merely because it is circular.

Evaluation tools:

- `scripts/omr/evaluate_photo_batch.py INPUT OUTPUT --workers 2`: runs supplied
  photos with 80 questions and right-aligned roll selection (override alignment
  with `--roll-alignment`). Writes predictions and timings, **not accuracy**.
- `scripts/omr/check_verified_labels.py LABELS OUTPUT`: compares only manually
  labeled fields and question marks. Unlabeled questions are never assumed blank.
- `omr/tests/test_roll_grid.py`: blank/dot/multi/repeated-zero/shifted-grid tests.

Private supplied photos, manual labels and diagnostics are excluded from Git
under `.omr-review-*/`. Test data used to tune a rule is development evidence,
not an independent holdout or a claim of 100% production accuracy.

Package layout (`backend/omr/`):

| Module | Responsibility |
|---|---|
| `document_detector.py` | **DocumentDetector** — largest plausible 4-corner quad in a frame (Canny + contours), full-res `detect()` and cheap `detect_live()` |
| `perspective_correction.py` | **PerspectiveCorrection** — warp the detected/manual quad to a canonical rectangle + minimal margin |
| `template_alignment.py` | **TemplateAlignment** — locates the 4 printed corner-marker squares near their expected positions, applies a small residual-correction warp |
| `image_enhancer.py` | **ImageEnhancer** — shadow removal, adaptive threshold, brightness normalization, CLAHE contrast, sharpen, white background |
| `bubble_detector.py` | **BubbleDetector** — the one generic fill/darkness sampling + winner-take-all `decide()` primitive, used for every bubble on the sheet |
| `roll_number_detector.py` | **RollNumberDetector** — reads all roll digits via BubbleDetector against `template.rollNumber[]` |
| `sheet_reader.py` | reads Program / Test-Name / questions via BubbleDetector, assembles answers/answerDetails/multi-marked/skipped/uncertain |
| `quality_validator.py` | **QualityValidator** — blur/brightness/glare/contrast/corner checks, shared status vocabulary for both the live loop and the full gate |
| `omr_processor.py` | **OmrProcessor** — the pipeline orchestrator (`detect_live()`, `process()`) |
| `results.py` | assembles the final JSON payload (field names Node/mobile consume) |
| `geometry.py`, `template_io.py`, `constants.py` | shared quad/point math, template+image I/O, thresholds |

CLI (spawned by Node `omrScanService.js`): `backend/scripts/omr/omr_scanner.py <image> --mode detect|process [--manual-quad ...] [--save-corrected ...]`.
Warm worker: `backend/scripts/omr/omr_worker.py` (same two modes over a stdin/stdout JSON protocol, avoids per-call Python cold-start).

Template + reference artwork remain in `scripts/omr/` — `omr_template.json` describes the physical sheet layout (bubble coordinates, corner-marker positions) and is data, not part of the CV pipeline.

## Architecture

```
Camera / gallery upload
  → detect_live (live loop only, ~400ms cadence): DocumentDetector.detect_live
       + QualityValidator quick checks → status + live polygon overlay
  → process (one call, camera and gallery identical):
       DocumentDetector.detect  (or client-supplied manual quad)
       → PerspectiveCorrection.warp_to_document
       → TemplateAlignment.align       (corner-marker verification/refinement)
       → QualityValidator.validate_full  (reject here if not ok)
       → ImageEnhancer.enhance
       → RollNumberDetector.read + sheet_reader.read  (BubbleDetector under both)
       → results.build_success_payload → JSON
```

There is no camera/gallery branching anywhere in this pipeline — both call
`OmrProcessor.process()` identically.

## Shared status vocabulary

`constants.py`'s `STATUS_*` / `VALIDATION_MESSAGES` are the single source of
truth for both the JSON `status` field and the mobile app's display text
(`mobile/src/components/omr/scanner/QualityValidator.ts`): `no-document`,
`too-far`, `partial-corners`, `blurry`, `unstable`, `dark`, `glare`,
`low-quality`, `ready`, `error`. Adding a status requires updating both
places.

## Output (field names are a stable contract)

```json
{
  "ok": true,
  "rollNumber": "1234567890",
  "rollNumberComplete": true,
  "program": "Eduapt",
  "testName": "OT-1",
  "answers": { "1": ["A"], "2": [] },
  "answerDetails": { "1": { "status": "answered", "confidence": 0.92, "marked": ["A"], "bubbles": {} } },
  "warnings": [],
  "qualityScore": 81.5,
  "qualityChecks": { "blurVariance": 147.9, "brightness": 173.3, "contrast": 44.9 },
  "scanConfidence": 0.73,
  "answeredCount": 87,
  "multiMarkedQuestions": [],
  "skippedQuestions": [12],
  "uncertain": [5, 9],
  "correctedImageSaved": true
}
```

`answers` stays a map for Node grading; blank/multi-marked questions use
`[]` so the grader never invents marks. These field names are consumed
directly by `backend/controllers/omrController.js` and the mobile app —
don't rename without updating both.

## Node integration

`backend/services/omrScanService.js` exposes `detectLive(imagePath)` and
`processOmrSheet(imagePath, { manualQuad, correctedOutputPath })`, preferring
the warm worker (`omrWorker.js`) and falling back to a cold `omr_scanner.py`
spawn. Set `OMR_PYTHON_BIN` if Python isn't auto-detected.

## Design notes / deliberate scope

- No SIFT feature-matching or ArUco-marker fallback — a single contour-based
  detector, matching a standard Adobe-Scan-style pipeline. A raw camera
  frame always has visible desk/background around the sheet, so a clean
  quad is expected; gallery uploads that are already tightly cropped (no
  visible border) fall back to enhancing the full image instead of
  rejecting (see `document_detector.py` reasons + `omr_processor.py`).
- Thresholds in `constants.py` are engineering-judgment starting points, not
  calibration re-derived from production data — expect to revisit them
  after testing against real printed sheets.

## Error handling

The engine never throws to Node — always `{ ok: false, status, error, ... }`
on rejection, `{ ok: true, ... }` on success.
