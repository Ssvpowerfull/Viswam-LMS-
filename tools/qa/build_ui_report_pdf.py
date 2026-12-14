"""Render a docs/ markdown report to a send-ready PDF with the screenshots embedded.

Run from the repo root with a venv that has `markdown`:
  <venv>/bin/python tools/qa/build_ui_report_pdf.py [out.pdf] [source.md]
Default source is docs/UI_FINDINGS_NOT_IN_PDF.md.
Needs headless Chromium (Playwright's build is used if CHROME is unset).
"""
import os
import subprocess
import sys
import tempfile
from pathlib import Path

import markdown

DOCS = Path("docs").resolve()
SRC = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else DOCS / "UI_FINDINGS_NOT_IN_PDF.md"
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else DOCS / "SkillHour_UI_Findings_Not_In_Audit_2026-12-11.pdf").resolve()
CHROME = os.environ.get("CHROME", str(Path.home() / ".cache/ms-playwright/chromium-1254/chrome-linux64/chrome"))

CSS = """
@page { size: A4; margin: 16mm 14mm; }
body { font: 10.5pt/1.5 'Liberation Sans', Arial, sans-serif; color: #1f2937; }
h1 { font-size: 20pt; margin: 0 0 6pt; color: #0b1b33; }
h2 { font-size: 13pt; margin: 18pt 0 4pt; padding-top: 6pt; border-top: 1px solid #e5e7eb; color: #0b1b33; break-after: avoid; }
p { margin: 4pt 0; }
table { border-collapse: collapse; width: 100%; font-size: 9pt; margin: 6pt 0; }
th, td { border: 1px solid #d1d5db; padding: 3pt 5pt; text-align: left; vertical-align: top; }
th { background: #f3f4f6; }
td:first-child { white-space: nowrap; }
img { display: block; max-width: 100%; max-height: 95mm; margin: 6pt 0; border: 1px solid #d1d5db; break-inside: avoid; }
code { font: 8.5pt 'Liberation Mono', monospace; background: #f3f4f6; padding: 0 2pt; }
hr { border: 0; border-top: 2px solid #0b1b33; margin: 12pt 0; }
"""

body = markdown.markdown(SRC.read_text(), extensions=["tables"])
html = f"<!doctype html><html><head><meta charset='utf-8'><base href='{DOCS.as_uri()}/'><style>{CSS}</style></head><body>{body}</body></html>"
with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False) as f:
    f.write(html)
subprocess.run([CHROME, "--headless", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files",
                "--no-pdf-header-footer", f"--print-to-pdf={OUT}", Path(f.name).as_uri()],
               check=True, capture_output=True)
os.unlink(f.name)
assert OUT.stat().st_size > 50_000, "PDF too small — images probably did not load"
print(OUT, OUT.stat().st_size)
