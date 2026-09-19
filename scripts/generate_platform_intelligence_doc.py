from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.section import WD_SECTION_START
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.style import WD_STYLE_TYPE
from pathlib import Path

OUT = Path(r"E:\Vishwam LMS\Vishwam-LMS-Platform-Intelligence-Executive-Brief.docx")

NAVY = "0B2545"
BLUE = "2E74B5"
DARK_BLUE = "1F4D78"
MUTED = "667085"
LIGHT = "F2F4F7"
PALE_BLUE = "E8EEF5"
GREEN = "16794A"
AMBER = "7A5A00"
RED = "9B1C1C"
WHITE = "FFFFFF"
BLACK = "111827"


def set_font(run, size=11, color=BLACK, bold=False, italic=False, name="Calibri"):
    run.font.name = name
    run._element.get_or_add_rPr().rFonts.set(qn("w:ascii"), name)
    run._element.get_or_add_rPr().rFonts.set(qn("w:hAnsi"), name)
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    run.bold = bold
    run.italic = italic


def shade(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def cell_margins(cell, top=80, start=120, bottom=80, end=120):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for side, value in (("top", top), ("start", start), ("bottom", bottom), ("end", end)):
        node = tc_mar.find(qn(f"w:{side}"))
        if node is None:
            node = OxmlElement(f"w:{side}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_cell_text(cell, text, bold=False, color=BLACK, size=9.5, align=WD_ALIGN_PARAGRAPH.LEFT):
    cell.text = ""
    p = cell.paragraphs[0]
    p.alignment = align
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.05
    r = p.add_run(str(text))
    set_font(r, size=size, color=color, bold=bold)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
    cell_margins(cell)


def set_table_geometry(table, widths_dxa, indent=120):
    table.autofit = False
    tbl_pr = table._tbl.tblPr
    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), str(sum(widths_dxa)))
    tbl_w.set(qn("w:type"), "dxa")
    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), str(indent))
    tbl_ind.set(qn("w:type"), "dxa")
    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths_dxa:
        col = OxmlElement("w:gridCol")
        col.set(qn("w:w"), str(width))
        grid.append(col)
    for row in table.rows:
        for i, cell in enumerate(row.cells):
            tc_pr = cell._tc.get_or_add_tcPr()
            tc_w = tc_pr.find(qn("w:tcW"))
            if tc_w is None:
                tc_w = OxmlElement("w:tcW")
                tc_pr.append(tc_w)
            tc_w.set(qn("w:w"), str(widths_dxa[i]))
            tc_w.set(qn("w:type"), "dxa")


def set_repeat_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    header = OxmlElement("w:tblHeader")
    header.set(qn("w:val"), "true")
    tr_pr.append(header)


def add_table(doc, headers, rows, widths, aligns=None):
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    table.style = "Table Grid"
    for i, h in enumerate(headers):
        set_cell_text(table.rows[0].cells[i], h, bold=True, color=NAVY, size=9.2)
        shade(table.rows[0].cells[i], LIGHT)
    set_repeat_header(table.rows[0])
    for row_data in rows:
        cells = table.add_row().cells
        for i, value in enumerate(row_data):
            align = aligns[i] if aligns else WD_ALIGN_PARAGRAPH.LEFT
            set_cell_text(cells[i], value, size=9.2, align=align)
    set_table_geometry(table, widths)
    return table


def add_field(paragraph, field):
    run = paragraph.add_run()
    fld_char = OxmlElement("w:fldChar")
    fld_char.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = field
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    for node in (fld_char, instr, separate, text, end):
        run._r.append(node)
    set_font(run, size=8.5, color=MUTED)


def add_kpi_strip(doc, values):
    table = doc.add_table(rows=2, cols=len(values))
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    widths = [9360 // len(values)] * len(values)
    widths[-1] += 9360 - sum(widths)
    for i, (value, label) in enumerate(values):
        c1, c2 = table.rows[0].cells[i], table.rows[1].cells[i]
        set_cell_text(c1, value, bold=True, color=NAVY, size=16, align=WD_ALIGN_PARAGRAPH.CENTER)
        set_cell_text(c2, label.upper(), bold=True, color=MUTED, size=7.5, align=WD_ALIGN_PARAGRAPH.CENTER)
        shade(c1, PALE_BLUE)
        shade(c2, PALE_BLUE)
    set_table_geometry(table, widths)
    doc.add_paragraph().paragraph_format.space_after = Pt(0)


def add_callout(doc, title, body, fill=PALE_BLUE):
    table = doc.add_table(rows=1, cols=1)
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    cell = table.cell(0, 0)
    shade(cell, fill)
    cell.text = ""
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(3)
    r = p.add_run(title)
    set_font(r, size=10, color=NAVY, bold=True)
    p2 = cell.add_paragraph()
    p2.paragraph_format.space_after = Pt(0)
    p2.paragraph_format.line_spacing = 1.08
    set_font(p2.add_run(body), size=9.5, color=BLACK)
    cell_margins(cell, top=120, bottom=120, start=160, end=160)
    set_table_geometry(table, [9360])


doc = Document()
sec = doc.sections[0]
sec.top_margin = Inches(1)
sec.bottom_margin = Inches(0.82)
sec.left_margin = Inches(1)
sec.right_margin = Inches(1)
sec.header_distance = Inches(0.492)
sec.footer_distance = Inches(0.492)

styles = doc.styles
normal = styles["Normal"]
normal.font.name = "Calibri"
normal._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
normal.font.size = Pt(11)
normal.font.color.rgb = RGBColor.from_string(BLACK)
normal.paragraph_format.space_before = Pt(0)
normal.paragraph_format.space_after = Pt(6)
normal.paragraph_format.line_spacing = 1.10

for style_name, size, color, before, after in (
    ("Heading 1", 16, BLUE, 16, 8),
    ("Heading 2", 13, BLUE, 12, 6),
    ("Heading 3", 12, DARK_BLUE, 8, 4),
):
    s = styles[style_name]
    s.font.name = "Calibri"
    s._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
    s._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
    s.font.size = Pt(size)
    s.font.bold = True
    s.font.color.rgb = RGBColor.from_string(color)
    s.paragraph_format.space_before = Pt(before)
    s.paragraph_format.space_after = Pt(after)
    s.paragraph_format.keep_with_next = True

for list_name in ("List Bullet", "List Number"):
    s = styles[list_name]
    s.font.name = "Calibri"
    s.font.size = Pt(11)
    s.paragraph_format.left_indent = Inches(0.5)
    s.paragraph_format.first_line_indent = Inches(-0.25)
    s.paragraph_format.space_after = Pt(8)
    s.paragraph_format.line_spacing = 1.167

header = sec.header
hp = header.paragraphs[0]
hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
set_font(hp.add_run("VISHWAM LMS  |  EXECUTIVE BRIEF"), size=8, color=MUTED, bold=True)
footer = sec.footer
fp = footer.paragraphs[0]
fp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
set_font(fp.add_run("Platform Intelligence  |  "), size=8.5, color=MUTED)
add_field(fp, "PAGE")

# Opening block: memo masthead pattern.
p = doc.add_paragraph()
p.paragraph_format.space_before = Pt(12)
p.paragraph_format.space_after = Pt(4)
set_font(p.add_run("PLATFORM INTELLIGENCE"), size=23, color=NAVY, bold=True)
p = doc.add_paragraph()
p.paragraph_format.space_after = Pt(15)
set_font(p.add_run("Executive measurement framework for audience, engagement, delivery, reliability, and capacity"), size=13, color=MUTED)

for label, value in (
    ("Prepared for", "Executive visitors and institutional stakeholders"),
    ("Prepared by", "Vishwam LMS"),
    ("Report date", "25 August 2026"),
    ("Status", "Executive prototype - production telemetry integration required"),
):
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(2)
    set_font(p.add_run(f"{label}: "), size=10.5, color=BLACK, bold=True)
    set_font(p.add_run(value), size=10.5, color=BLACK)

add_callout(
    doc,
    "Data integrity notice",
    "Figures in this brief are demonstration values used to validate presentation design. They must be replaced by verified production telemetry before the report is presented as an operational record.",
)

doc.add_heading("Executive snapshot", level=1)
add_kpi_strip(doc, [("24,680", "Total users"), ("1,638", "Online now"), ("742", "Concurrent viewers"), ("186", "Schools")])
add_kpi_strip(doc, [("3,842", "Active today"), ("1.84 TB", "Data delivered"), ("99.97%", "Availability"), ("1,892", "Peak concurrency")])

p = doc.add_paragraph()
set_font(p.add_run("Executive interpretation. "), size=11, color=NAVY, bold=True)
set_font(p.add_run("The proposed view answers four immediate questions: who is using the platform, what they are doing, whether the experience is healthy, and how much safe growth capacity remains."), size=11)

doc.add_heading("Metric definitions", level=1)
add_table(
    doc,
    ["Metric", "Operational definition", "Recommended window"],
    [
        ["Total users", "Registered, non-deleted accounts across all permitted roles.", "Current total"],
        ["Online now", "Unique authenticated users with a valid activity heartbeat.", "Last 90 seconds"],
        ["Concurrent users", "Unique authenticated users active within the same rolling interval.", "Rolling 5 minutes"],
        ["Concurrent viewers", "Unique users with an active media-playback heartbeat.", "Last 30 seconds"],
        ["Active today", "Unique users completing a meaningful authenticated action today.", "Calendar day, IST"],
        ["Peak concurrency", "Maximum concurrent-user count recorded in the reporting period.", "Minute-level peak"],
    ],
    [1700, 5560, 2100],
)

doc.add_page_break()
doc.add_heading("1. Audience and live activity", level=1)
p = doc.add_paragraph("The audience section should separate registered reach from actual usage. Live values must be based on recent application heartbeats, not login counts or estimated percentages.")

doc.add_heading("Audience composition", level=2)
add_table(
    doc,
    ["Audience segment", "Count", "Share", "Current interpretation"],
    [
        ["Students", "21,940", "88.9%", "Primary learning audience"],
        ["Teachers", "1,824", "7.4%", "Instruction and classroom operations"],
        ["School administrators", "716", "2.9%", "Institution-level management"],
        ["Platform administrators", "200", "0.8%", "Platform operations and governance"],
    ],
    [2200, 1200, 1100, 4860],
    [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.LEFT],
)

doc.add_heading("Current activity mix", level=2)
add_table(
    doc,
    ["Meaningful activity", "Users now", "Share of online audience"],
    [
        ["Watching video", "742", "45.3%"],
        ["Browsing courses", "516", "31.5%"],
        ["Taking examinations", "238", "14.5%"],
        ["Other authenticated activity", "142", "8.7%"],
    ],
    [5100, 1800, 2460],
    [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT],
)

doc.add_heading("Concurrent-user reporting", level=2)
for text in (
    "Show users online now together with the exact heartbeat window.",
    "Show today's peak, peak time, and rolling trend by minute or five-minute interval.",
    "Separate platform activity from concurrent video viewing and examination activity.",
    "Deduplicate users across browser tabs and reconnecting devices where technically possible.",
):
    doc.add_paragraph(text, style="List Bullet")

doc.add_heading("2. Engagement and adoption", level=1)
add_kpi_strip(doc, [("5,106", "Sessions today"), ("2,416 h", "Watch time"), ("63%", "Returning users"), ("153", "Active schools")])

add_table(
    doc,
    ["Access channel", "Active users today", "Share"],
    [["Mobile", "2,256", "58.7%"], ["Web", "984", "25.6%"], ["TV", "412", "10.7%"], ["Desktop", "190", "4.9%"]],
    [4300, 2500, 2560],
    [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT],
)

doc.add_page_break()
doc.add_heading("3. Traffic and media delivery", level=1)
p = doc.add_paragraph("External presentations should use provider-neutral language. Report application delivery, media delivery, object storage, and origin traffic without displaying vendor names or credentials.")

add_kpi_strip(doc, [("1.84 TB", "Data today"), ("48.3 TB", "Data this month"), ("91%", "Media cache hit"), ("99.94%", "Playback success")])

doc.add_heading("Delivery profile", level=2)
add_table(
    doc,
    ["Traffic category", "Delivery-network share", "Origin share", "Executive reading"],
    [
        ["Application assets", "72%", "28%", "Optimization opportunity remains"],
        ["Video streaming", "91%", "9%", "Healthy media offload"],
        ["Downloads", "88%", "12%", "Healthy distribution efficiency"],
        ["Images", "96%", "4%", "Highly efficient caching"],
    ],
    [2500, 1900, 1500, 3460],
    [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.LEFT],
)

doc.add_heading("Traffic measurements to retain", level=2)
for text in (
    "Requests and data delivered by hour, day, month, school, device type, and geography.",
    "Cached traffic versus origin traffic, including cache-hit percentage by content category.",
    "Peak requests per second, total API requests, payload size, and unsuccessful requests.",
    "Video plays, watch time, startup delay, buffering, failed playback, and completed downloads.",
):
    doc.add_paragraph(text, style="List Bullet")

doc.add_heading("4. Reliability and capacity", level=1)
add_table(
    doc,
    ["Service area", "Status", "Performance indicator", "Current load"],
    [
        ["Application experience", "Healthy", "284 ms p95 response", "42%"],
        ["Media delivery", "Healthy", "99.94% successful", "58%"],
        ["Data services", "Healthy", "41 ms p95 response", "37%"],
        ["Object storage", "Healthy", "99.99% successful", "29%"],
    ],
    [2700, 1400, 3000, 2260],
    [WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.LEFT, WD_ALIGN_PARAGRAPH.RIGHT, WD_ALIGN_PARAGRAPH.RIGHT],
)

add_callout(
    doc,
    "Capacity statement",
    "Demonstration model: 1,638 current concurrent users against an estimated safe capacity of 4,800, representing 34% utilization and 3,162 users of headroom. Safe capacity must be validated by controlled load testing before contractual or public use.",
    fill=LIGHT,
)

doc.add_page_break()
doc.add_heading("5. Institution-level intelligence", level=1)
p = doc.add_paragraph("Institution reporting should help leadership identify adoption, support requirements, and unusual consumption while protecting individual user privacy.")

add_table(
    doc,
    ["Institution measure", "Why it matters", "Presentation rule"],
    [
        ["Onboarded and active schools", "Shows footprint and adoption.", "Show totals and period-over-period change."],
        ["Active users per school", "Reveals engagement depth.", "Use institution-level aggregates."],
        ["Watch time and downloads", "Explains learning and delivery demand.", "Show trends and normalized rates."],
        ["Data consumption", "Supports capacity and commercial planning.", "Display totals and limit proximity."],
        ["Inactive institutions", "Enables targeted adoption support.", "Use thresholds approved by leadership."],
    ],
    [2500, 3260, 3600],
)

doc.add_heading("6. Measurement readiness", level=1)
add_table(
    doc,
    ["Measurement area", "Current position", "Required action", "Priority"],
    [
        ["Registered users", "Available from application records", "Validate role filters and deleted-account rules", "High"],
        ["Online and concurrent users", "Not reliably measured platform-wide", "Add authenticated presence heartbeat and deduplication", "Critical"],
        ["Concurrent video viewers", "Playback activity exists but lacks a unified live count", "Add playback heartbeat and expiry logic", "Critical"],
        ["OTT downloads and watch usage", "Substantial usage records already exist", "Normalize definitions and reconcile delivery totals", "High"],
        ["Application traffic", "Infrastructure logs exist outside the executive view", "Aggregate request, latency, and error telemetry", "High"],
        ["Capacity", "No production-safe figure is proven in the application", "Run staged load tests and establish thresholds", "Critical"],
    ],
    [1950, 2650, 3600, 1160],
)

doc.add_heading("7. Implementation recommendation", level=1)
for i, (title, detail) in enumerate((
    ("Instrument presence", "Record authenticated user and playback heartbeats with short expiry windows."),
    ("Aggregate telemetry", "Produce minute, hourly, daily, monthly, school, and channel summaries."),
    ("Reconcile delivery", "Compare application-recorded usage with infrastructure delivery totals."),
    ("Validate capacity", "Test browsing, video, download, and examination workloads under controlled concurrency."),
    ("Publish executive views", "Expose only aggregated, vendor-neutral metrics with clear definitions and timestamps."),
), start=1):
    p = doc.add_paragraph(style="List Number")
    r = p.add_run(f"{title}: ")
    set_font(r, size=11, color=NAVY, bold=True)
    set_font(p.add_run(detail), size=11)

doc.add_heading("Executive conclusion", level=1)
p = doc.add_paragraph()
set_font(p.add_run("The reporting experience should be credible before it is impressive. "), size=11, color=NAVY, bold=True)
set_font(p.add_run("Every displayed value should state its definition, measurement window, last-update time, and source category. Estimates and demonstrations should never be presented as production facts."), size=11)

doc.add_heading("Appendix: approved vendor-neutral terminology", level=1)
add_table(
    doc,
    ["Use this label", "Meaning"],
    [
        ["Application delivery", "Distribution of the web application and static assets"],
        ["Media delivery network", "Distribution of video, images, and downloads"],
        ["Application server", "Backend application processing"],
        ["Data services", "Primary operational database and related data processing"],
        ["Object storage", "Durable storage for media and uploaded files"],
        ["Platform telemetry", "Aggregated operational measurements and event records"],
    ],
    [3000, 6360],
)

props = doc.core_properties
props.title = "Vishwam LMS Platform Intelligence - Executive Brief"
props.subject = "Executive measurement framework"
props.author = "Vishwam LMS"
props.keywords = "analytics, concurrent users, traffic, capacity, executive reporting"

doc.save(OUT)
print(OUT)
