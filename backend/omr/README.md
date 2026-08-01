# Enterprise OMR (OpenCV, offline)
#
# Package layout:
#   backend/omr/
#     detector.py         sheet localization (ArUco → document+corners)
#     preprocess.py       CLAHE, shadow removal, adaptive threshold
#     aruco.py            ArUco detect / warp / orientation
#     bubble_detector.py  template-grid fill + darkness metrics
#     confidence.py       winner-take-all + UNCERTAIN (<80%)
#     quality.py          blur / lighting / fold / motion checks
#     grader.py           JSON assembly (legacy + enterprise)
#     template_loader.py  template + EXIF image load
#     yolo_fallback.py    optional YOLOv8 refine (disabled by default)
#     scanner.py          orchestrator
#     _engine.py          legacy document/corner warp + quick_check stages
#
# CLI (spawned by Node omrScanService.js):
#   backend/scripts/omr/omr_scanner.py <image> [--mode full|quick] [--template ...]
#
# Template + reference artwork remain in scripts/omr/ for calibration continuity.

## Architecture

```
Camera (Expo)
  → quick_check (~1s poll): lighting / blur / document / corners
  → full scan on auto-capture
       → localize_sheet (ArUco if present, else registration squares)
       → enhance_for_bubbles (CLAHE + shadow + best threshold)
       → bubble metrics (fill + darkness + confidence)
       → UNCERTAIN if confidence < 80%
       → JSON → Node → grade vs answer key
```

## Output (enterprise fields + backward compatible)

```json
{
  "ok": true,
  "rollNumber": "1234567890",
  "program": "Eduapt",
  "testName": "OT-1",
  "answers": { "1": ["A"], "2": [] },
  "answersDetailed": [
    { "question": 1, "answer": "A", "confidence": 99.2, "status": "answered" },
    { "question": 2, "answer": "UNCERTAIN", "confidence": 72.1, "status": "uncertain" }
  ],
  "warnings": [],
  "qualityScore": 97,
  "scanConfidence": 0.91,
  "localizationMethod": "document+corners",
  "uncertain": [2]
}
```

`answers` stays a map for Node grading. Uncertain / multi / blank questions use `[]`
so the grader does not invent marks.

## ArUco (optional on physical sheets)

Print DICT_4X4_50 markers with IDs:
- 0 = top-left, 1 = top-right, 2 = bottom-right, 3 = bottom-left

Current Viswam sheets use black corner squares — the pipeline **falls back**
automatically. Add ArUco to new print runs for stronger orientation lock.

## Node integration

Unchanged: `backend/services/omrScanService.js` spawns
`scripts/omr/omr_scanner.py`. Set `OMR_PYTHON_BIN` if needed.

## Performance targets

| Mode | Budget | Notes |
|------|--------|-------|
| quick_check | ≤ 200–400 ms | no bubble read |
| full scan | ≤ 1 s | canonical 1654×2339 |
| throughput | 100k/day | horizontal scale Node workers; one Python child per scan |

Optimizations already applied:
- work-size document detect before full warp
- Gaussian denoise instead of NLMeans on canonical pages
- YOLO never loaded unless `OMR_YOLO_FALLBACK=1`

For high QPS: run a sticky Python worker pool (or Redis queue + N scanner
processes) instead of cold-spawning per request.

## Mobile capture (Expo) — recommended upgrades

1. **Live edge overlay** — draw `quickCheck.overlay.documentQuad` on CameraView
2. **Sheet guide** — keep A4 portrait mask; require all 4 corners inside
3. **Auto-capture** — already: stable ready ticks → capture (keep)
4. **Stability** — accelerometer / gyro gate before firing
5. **Focus lock** — `CameraView` `autofocus="on"` then lock after ready
6. **Exposure lock** — reduce flicker on white paper (platform APIs / animate)
7. **Best timing** — capture on 2nd consecutive `ready` with blurVariance rising

## Error handling

Scanner never throws to Node — always `{ ok: false, error, ... }`.
User-facing reasons: lighting, blur, glare, incomplete corners, roll unclear.

## Tests

```bash
cd backend/scripts/omr
python test_omr_scanner.py
```

## YOLO fallback (optional)

```bash
export OMR_YOLO_FALLBACK=1
export OMR_YOLO_WEIGHTS=/path/to/bubbles_yolov8n.pt
```

Without trained weights the stub is a no-op; OpenCV remains primary.
