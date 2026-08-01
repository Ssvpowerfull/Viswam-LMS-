# OMR bubble-sheet scanner

> **Enterprise implementation:** `backend/omr/` (modular OpenCV pipeline).  
> This folder keeps the **CLI**, **template**, **reference art**, and **tests**.

Reads a photographed Viswam Edutech OMR answer sheet (roll number, program,
test name, 100 questions) using OpenCV. Invoked from Node via
`backend/services/omrScanService.js` (spawns this script as a subprocess).

## Files

- `omr_scanner.py` — CLI entrypoint → `backend/omr.scanner`. Prints one JSON object.
  - Localization: **ArUco** (if printed) → document quad + **registration squares**.
  - Enhancement / quality: CLAHE + blur / dark / glare / fold gates.
  - Bubbles: template-grid fill + darkness + confidence; **UNCERTAIN** if &lt; 80%.
  - `--mode quick` for live auto-capture. `--save-corrected` writes aligned JPEG.
- `../omr/README.md` — architecture, Node integration, mobile capture, YOLO fallback.
- `omr_template.json` — calibrated bubble centers + corner markers.
- `omr_template_reference.png` — canonical blank sheet (200 DPI).
- `test_omr_scanner.py` — accuracy suite (expect `55 passed, 0 failed`).

## Running the tests

```bash
pip install -r ../../requirements.txt
python test_omr_scanner.py
```

## Local/dev setup

Needs Python 3.10+ with `opencv-python-headless`, `numpy`, `Pillow`.
Set `OMR_PYTHON_BIN` if the interpreter is not on PATH.

## Deployment

`backend/Dockerfile` installs Python deps into `/opt/omr-venv`. Scanner failures
return `{ ok: false, error }` so Node can fall back to manual entry.
