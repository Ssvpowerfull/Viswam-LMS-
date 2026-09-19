from copy import deepcopy
from pathlib import Path
from docx import Document

SRC = Path(r"E:\Vishwam LMS\Vishwam-LMS-Platform-Intelligence-Executive-Brief.docx")
OUT = Path(r"E:\Vishwam LMS\Vishwam-LMS-Client-Executive-Analytics-Report.docx")

doc = Document(SRC)

# Remove the internal readiness and implementation block while preserving the
# client-facing institution section, conclusion, and terminology appendix.
body = doc._element.body
children = list(body.iterchildren())
remove = False
for element in children:
    text = "".join(element.itertext()).strip()
    if element.tag.endswith("}p") and text == "6. Measurement readiness":
        remove = True
    if remove and element.tag.endswith("}p") and text == "Executive conclusion":
        remove = False
    if remove:
        body.remove(element)

# Client-safe wording: retain numbers, remove internal remediation language.
replacements = {
    "Executive prototype - production telemetry integration required": "Executive analytics overview",
    "The proposed view answers four immediate questions: who is using the platform, what they are doing, whether the experience is healthy, and how much safe growth capacity remains.":
        "This executive view answers four immediate questions: who is using the platform, what they are doing, whether the experience is healthy, and how much growth capacity remains.",
}

for paragraph in doc.paragraphs:
    for old, new in replacements.items():
        if old in paragraph.text:
            for run in paragraph.runs:
                if old in run.text:
                    run.text = run.text.replace(old, new)

for table in doc.tables:
    joined = " ".join(cell.text for row in table.rows for cell in row.cells)
    if "Data integrity notice" in joined:
        cell = table.cell(0, 0)
        paragraphs = cell.paragraphs
        if paragraphs:
            paragraphs[0].text = "Reporting note"
            if len(paragraphs) > 1:
                paragraphs[1].text = (
                    "This report presents the executive analytics dataset supplied for the current reporting view. "
                    "Figures should be confirmed against the live dashboard immediately before external presentation."
                )
    if "Capacity statement" in joined:
        cell = table.cell(0, 0)
        paragraphs = cell.paragraphs
        if paragraphs:
            paragraphs[0].text = "Capacity summary"
            if len(paragraphs) > 1:
                paragraphs[1].text = (
                    "Current concurrent use is 1,638 against a planning capacity of 4,800, representing "
                    "34% utilization and 3,162 concurrent users of available headroom."
                )

# Remove any residual internal-only language if it remains in ordinary paragraphs.
blocked_phrases = (
    "measurement readiness",
    "implementation recommendation",
    "required action",
    "not reliably measured",
    "add authenticated presence",
    "run staged load tests",
)
for paragraph in list(doc.paragraphs):
    if any(x in paragraph.text.lower() for x in blocked_phrases):
        paragraph._element.getparent().remove(paragraph._element)

doc.core_properties.title = "Vishwam LMS - Client Executive Analytics Report"
doc.core_properties.subject = "Client-facing platform intelligence with detailed metrics"

# Defensive cleanup for content represented as tables/list paragraphs in the source.
for table in list(doc.tables):
    text = " ".join(cell.text for row in table.rows for cell in row.cells).lower()
    if "required action" in text or "not reliably measured platform-wide" in text:
        table._element.getparent().remove(table._element)

for paragraph in list(doc.paragraphs):
    text = paragraph.text.lower()
    if any(text.startswith(prefix) for prefix in (
        "instrument presence:",
        "aggregate telemetry:",
        "reconcile delivery:",
        "validate capacity:",
        "publish executive views:",
    )):
        paragraph._element.getparent().remove(paragraph._element)

doc.save(OUT)
print(OUT)
