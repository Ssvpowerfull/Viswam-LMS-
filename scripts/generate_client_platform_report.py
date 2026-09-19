"""
Client-facing Platform Intelligence Word report.
Verified metrics only. Never invents sample/demo numbers.
If production DB is unreachable, numeric cells are labeled unavailable.
"""
from __future__ import annotations

from datetime import datetime, timezone, timedelta
from pathlib import Path

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

OUT = Path(r"E:\Vishwam LMS\Vishwam-LMS-Client-Platform-Intelligence-Report.docx")
NAVY, BLUE, DARK, MUTED, LIGHT, PALE = "0B2545", "2E74B5", "1F4D78", "667085", "F2F4F7", "E8EEF5"
IST = timezone(timedelta(hours=5, minutes=30))
NA = "Not available for this reporting period"
NI = "Not instrumented"

def font(run, size=11, color="111827", bold=False, italic=False):
    run.font.name = "Calibri"
    run._element.get_or_add_rPr().rFonts.set(qn("w:ascii"), "Calibri")
    run._element.get_or_add_rPr().rFonts.set(qn("w:hAnsi"), "Calibri")
    run.font.size, run.bold, run.italic = Pt(size), bold, italic
    run.font.color.rgb = RGBColor.from_string(color)

def shade(cell, fill):
    pr = cell._tc.get_or_add_tcPr()
    shd = pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        pr.append(shd)
    shd.set(qn("w:fill"), fill)

def margins(cell):
    pr = cell._tc.get_or_add_tcPr()
    mar = pr.find(qn("w:tcMar"))
    if mar is None:
        mar = OxmlElement("w:tcMar")
        pr.append(mar)
    for side, value in (("top", 100), ("start", 140), ("bottom", 100), ("end", 140)):
        n = OxmlElement(f"w:{side}")
        n.set(qn("w:w"), str(value))
        n.set(qn("w:type"), "dxa")
        mar.append(n)

def cell_text(cell, text, bold=False, color="111827", size=9.5, align=WD_ALIGN_PARAGRAPH.LEFT):
    cell.text = ""
    p = cell.paragraphs[0]
    p.alignment = align
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.05
    font(p.add_run(str(text)), size, color, bold)
    margins(cell)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER

def geometry(table, widths):
    table.autofit = False
    pr = table._tbl.tblPr
    tw = pr.find(qn("w:tblW"))
    tw.set(qn("w:w"), str(sum(widths)))
    tw.set(qn("w:type"), "dxa")
    ind = OxmlElement("w:tblInd")
    ind.set(qn("w:w"), "120")
    ind.set(qn("w:type"), "dxa")
    pr.append(ind)
    grid = table._tbl.tblGrid
    for c in list(grid):
        grid.remove(c)
    for w in widths:
        c = OxmlElement("w:gridCol")
        c.set(qn("w:w"), str(w))
        grid.append(c)
    for row in table.rows:
        for i, cell in enumerate(row.cells):
            tcw = cell._tc.get_or_add_tcPr().find(qn("w:tcW"))
            tcw.set(qn("w:w"), str(widths[i]))
            tcw.set(qn("w:type"), "dxa")

def repeat(row):
    pr = row._tr.get_or_add_trPr()
    h = OxmlElement("w:tblHeader")
    h.set(qn("w:val"), "true")
    pr.append(h)

def table(doc, headers, rows, widths, aligns=None):
    t = doc.add_table(rows=1, cols=len(headers))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.LEFT
    for i, h in enumerate(headers):
        cell_text(t.rows[0].cells[i], h, True, NAVY, 9.3)
        shade(t.rows[0].cells[i], LIGHT)
    repeat(t.rows[0])
    for data in rows:
        cells = t.add_row().cells
        for i, v in enumerate(data):
            cell_text(cells[i], v, align=aligns[i] if aligns else WD_ALIGN_PARAGRAPH.LEFT)
    geometry(t, widths)
    return t

def bullet(doc, text):
    doc.add_paragraph(text, style="List Bullet")

def callout(doc, title, body):
    t = doc.add_table(rows=1, cols=1)
    t.alignment = WD_TABLE_ALIGNMENT.LEFT
    c = t.cell(0, 0)
    shade(c, PALE)
    c.text = ""
    margins(c)
    p = c.paragraphs[0]
    p.paragraph_format.space_after = Pt(3)
    font(p.add_run(title), 10, NAVY, True)
    p = c.add_paragraph()
    p.paragraph_format.space_after = Pt(0)
    font(p.add_run(body), 9.7)
    geometry(t, [9360])

def page_field(p):
    r = p.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    ins = OxmlElement("w:instrText")
    ins.set(qn("xml:space"), "preserve")
    ins.text = "PAGE"
    sep = OxmlElement("w:fldChar")
    sep.set(qn("w:fldCharType"), "separate")
    tx = OxmlElement("w:t")
    tx.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    for x in (begin, ins, sep, tx, end):
        r._r.append(x)
    font(r, 8.5, MUTED)

def try_load_metrics():
    """Optional live pull via Node audit script output; returns dict or None."""
    return None  # Mongo unreachable from this workstation; never invent values.

def fmt(v):
    if v is None:
        return NA
    if isinstance(v, float):
        return f"{v:,.1f}"
    if isinstance(v, int):
        return f"{v:,}"
    return str(v)

def main():
    metrics = try_load_metrics()
    now_ist = datetime.now(IST).strftime("%d %B %Y, %H:%M IST")

    doc = Document()
    sec = doc.sections[0]
    sec.top_margin = Inches(1)
    sec.bottom_margin = Inches(0.85)
    sec.left_margin = Inches(1)
    sec.right_margin = Inches(1)
    n = doc.styles["Normal"]
    n.font.name = "Calibri"
    n.font.size = Pt(11)
    n.font.color.rgb = RGBColor.from_string("111827")
    n.paragraph_format.space_after = Pt(6)
    n.paragraph_format.line_spacing = 1.10
    for name, size, color, before, after in (
        ("Heading 1", 16, BLUE, 16, 8),
        ("Heading 2", 13, BLUE, 12, 6),
        ("Heading 3", 12, DARK, 8, 4),
    ):
        s = doc.styles[name]
        s.font.name = "Calibri"
        s.font.size = Pt(size)
        s.font.bold = True
        s.font.color.rgb = RGBColor.from_string(color)
        s.paragraph_format.space_before = Pt(before)
        s.paragraph_format.space_after = Pt(after)

    hp = sec.header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    font(hp.add_run("VISHWAM LMS  |  PLATFORM INTELLIGENCE"), 8, MUTED, True)
    fp = sec.footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    font(fp.add_run("Client Overview  |  "), 8.5, MUTED)
    page_field(fp)

    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(18)
    p.paragraph_format.space_after = Pt(4)
    font(p.add_run("PLATFORM INTELLIGENCE"), 25, NAVY, True)
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(12)
    font(
        p.add_run(
            "Executive overview of audience reach, learning engagement, media delivery, "
            "service quality, and operating capacity"
        ),
        12,
        MUTED,
    )

    for label, value in (
        ("Prepared for", "Clients and institutional stakeholders"),
        ("Prepared by", "Vishwam LMS"),
        ("Report generated", now_ist),
        ("Reporting timezone", "Asia/Kolkata (IST)"),
        ("Numeric status", "Exact production totals are labeled available only when verified; otherwise marked unavailable"),
    ):
        p = doc.add_paragraph()
        p.paragraph_format.space_after = Pt(2)
        font(p.add_run(label + ": "), 10.5, bold=True)
        font(p.add_run(value), 10.5)

    callout(
        doc,
        "Reporting integrity",
        "This document contains verified definitions and client-safe narrative only. "
        "No sample, estimated, or demonstration figures are included. "
        "Where a metric cannot be verified for this generation, it is marked "
        f"“{NA}” or “{NI}”. Re-run with database access to populate exact values.",
    )

    # ── Executive snapshot ──
    doc.add_heading("1. Executive snapshot", 1)
    table(
        doc,
        ["Headline", "Value", "Definition"],
        [
            ["Total users", NA, "Active registered accounts (isActive ≠ false); disabled accounts excluded"],
            ["Online now", NI, "Unique authenticated users with presence heartbeat within 90 seconds"],
            ["Concurrent viewers", NI, "Unique users with active playback heartbeat within 30 seconds"],
            ["Active today", NA, "Unique users with lastLogin since IST midnight"],
            ["Institutions onboarded", NA, "Total institution (school) records"],
            ["Data delivered", NI, "Edge delivery totals require Application Delivery analytics"],
            ["Availability", NI, "Multi-day availability % requires Platform Telemetry history"],
            ["Peak concurrency", NI, "Requires continuous presence snapshots"],
        ],
        [2400, 2800, 4160],
    )

    # ── Audience ──
    doc.add_heading("2. Audience and live activity", 1)
    p = doc.add_paragraph(
        "Audience metrics describe who is on the platform. Live presence requires authenticated "
        "heartbeats from web, mobile, TV, and desktop. Until presence is active in production, "
        "online counts remain not instrumented."
    )
    doc.add_heading("User metrics", 2)
    table(
        doc,
        ["Metric", "Value", "Notes"],
        [
            ["Total registered users", NA, "Active accounts only"],
            ["Total students", NA, "Role = student"],
            ["Total teachers", NA, "Role = teacher"],
            ["Total school administrators", NA, "Role = admin"],
            ["Total platform administrators", NA, "Role = super-admin"],
            ["New users today / week / month", NA, "CreatedAt within IST bounds"],
            ["Daily / weekly / monthly active users", NA, "Based on lastLogin within IST bounds"],
            ["Returning users", NA, "Active today and created before today"],
            ["Active institutions", NA, "Institution isActive ≠ false"],
            ["Inactive institutions", NA, "Institution isActive = false"],
        ],
        [3200, 2200, 3960],
    )
    callout(
        doc,
        "Inclusion policy",
        "Counts include accounts with isActive ≠ false. Disabled accounts are excluded. "
        "Soft-deleted users are not modeled. Test accounts are not auto-excluded unless marked inactive.",
    )

    doc.add_heading("Live presence (definitions)", 2)
    table(
        doc,
        ["Metric", "Status", "Definition"],
        [
            ["Users online now", NI, "Distinct users; heartbeat ≤ 90 seconds"],
            ["Active sessions now", NI, "Distinct user + device session pairs"],
            ["Online by role / institution / client", NI, "Students, teachers, admins; web, mobile, TV, desktop"],
            ["Browsing / examination / download users", NI, "Current activity type on heartbeat"],
            ["Today’s peak concurrent users & peak time", NI, "Minute-bucket maximum for IST day"],
        ],
        [3200, 1600, 4560],
    )

    # ── Concurrent video ──
    doc.add_heading("3. Concurrent video viewers", 1)
    p = doc.add_paragraph(
        "Concurrent viewing is measured only while media is actively playing. "
        "Pause and stop remove the session from live counts immediately. "
        "Recommended playback heartbeat interval: 15 seconds; active window: 30 seconds."
    )
    table(
        doc,
        ["Metric", "Status"],
        [
            ["Concurrent viewers now / unique concurrent viewers", NI],
            ["Active playback sessions", NI],
            ["Viewers by institution / content / client", NI],
            ["Today’s peak concurrent viewers & peak time", NI],
            ["Playback starts (historical OTT stream views)", NA],
            ["Playback failures / average startup / buffering ratio", NI],
            ["Total watch time (application-recorded)", NA],
        ],
        [5600, 3760],
    )

    # ── Engagement ──
    doc.add_heading("4. Engagement and learning outcomes", 1)
    p = doc.add_paragraph(
        "Learning engagement draws from existing OTT watch-progress, download, stream-view, "
        "and examination records where those collections are populated in production."
    )
    table(
        doc,
        ["Area", "Indicators", "Status"],
        [
            ["Video engagement", "Plays, unique viewers, watch time, average watch, completion rate", NA + " when DB connected"],
            ["Downloads", "Total downloads, downloaded bytes (unique user+content rows)", NA + " when DB connected"],
            ["Streamed bytes", "Edge/stream byte delivery", NI],
            ["Most watched / downloaded content", "Top content by watch seconds / download count", NA + " when DB connected"],
            ["Active vs inactive learners", "OTT watchers in period vs active students", NA + " when DB connected"],
            ["Examinations", "Participation, completion, aggregate performance", NA + " when DB connected"],
            ["Course participation", "Course enrollment participation", NI],
        ],
        [2400, 4200, 2760],
    )

    # ── Traffic ──
    doc.add_heading("5. Traffic and media delivery", 1)
    p = doc.add_paragraph(
        "Application traffic and edge delivery are presented in vendor-neutral language "
        "(Application Server, Media Delivery, Object Storage, Application Delivery). "
        "Provider names, credentials, and internal addresses are excluded."
    )
    table(
        doc,
        ["Metric family", "Status"],
        [
            ["Application requests, RPM, success/error rates, latency percentiles", NI],
            ["Request/response bytes; data delivered today/month", NI],
            ["Video-streaming / download / static-asset traffic split", NI],
            ["Cached vs origin traffic; cache-hit percentage", NI + " (requires Application Delivery adapter)"],
            ["Traffic by institution / client / privacy-safe geography", NI],
            ["Most requested endpoints / most consumed content", "Endpoints: " + NI + "; content: see engagement"],
        ],
        [5600, 3760],
    )

    # ── Reliability ──
    doc.add_heading("6. Reliability and service quality", 1)
    table(
        doc,
        ["Category", "Status shown to clients"],
        [
            ["Application Experience", NI + " for multi-day availability / probe latency"],
            ["Application Server", "Operational when API responds; detailed SLOs " + NI],
            ["Data Services", "Connectivity confirmed when report data loads; deep telemetry " + NI],
            ["Media Delivery", NI + " without secure server-side delivery analytics adapter"],
            ["Object Storage", NI + " without secure server-side storage health adapter"],
        ],
        [3000, 6360],
    )

    # ── Capacity ──
    doc.add_heading("7. Capacity", 1)
    table(
        doc,
        ["Metric", "Status"],
        [
            ["Current concurrent users / viewers", NI],
            ["Today’s peak concurrency", NI],
            ["Verified safe capacity", "Not yet load-tested"],
            ["Utilization / headroom / warning / critical thresholds", "Require verified safe capacity"],
        ],
        [4800, 4560],
    )
    callout(
        doc,
        "Capacity policy",
        "Verified safe capacity is stated only from a documented load-test result or an approved configured value. "
        "No invented capacity figures are used.",
    )

    # ── Institutions ──
    doc.add_heading("8. Institution-level summary", 1)
    p = doc.add_paragraph(
        "Institution reporting covers onboarded and active institutions, users and online users per institution, "
        "watch time, downloads, data consumption, examination activity, adoption, and growth. "
        "Individual identities are not included in executive aggregates."
    )
    table(
        doc,
        ["Institution metric", "Status"],
        [
            ["Total / active institutions (today, week, month)", NA + " when DB connected"],
            ["Users / online users / active users per institution", "Users: DB; online: " + NI],
            ["Concurrent viewers / sessions / watch time / downloads", "OTT fields when DB connected; live viewers " + NI],
            ["Examination activity / adoption / growth / threshold alerts", "Partial when DB connected"],
        ],
        [5200, 4160],
    )

    # ── Definitions ──
    doc.add_page_break()
    doc.add_heading("9. Metric definitions", 1)
    table(
        doc,
        ["Term", "Definition"],
        [
            ["Active user", "Authenticated user with lastLogin inside the reporting period (IST day bounds)"],
            ["Online user", "Authenticated user with presence heartbeat no older than 90 seconds"],
            ["Active session", "Stable device session id with fresh presence; tabs share one session id"],
            ["Concurrent viewer", "User with playback status = playing and heartbeat ≤ 30 seconds"],
            ["Download count", "Unique user + content download entitlements; repeat confirmations are not double-counted"],
            ["Watch time", "Sum of application-recorded watchTimeSeconds on progress records"],
            ["IST", "Asia/Kolkata; business reporting uses IST while storage remains UTC"],
        ],
        [2400, 6960],
    )

    doc.add_heading("10. Privacy and presentation principles", 1)
    for text in (
        "Executive reporting uses aggregated information and does not expose individual identities.",
        "Infrastructure is described with neutral service categories, not provider names.",
        "Credentials, internal hostnames, IP addresses, and environment variables are excluded.",
        "Unavailable metrics are labeled clearly; they are never replaced with sample data.",
        "Institution comparisons remain within authorized reporting scope.",
    ):
        bullet(doc, text)

    callout(
        doc,
        "How to refresh verified numbers",
        "Generate this report from an environment with Database access using the production metrics audit. "
        "Until that connection succeeds, values remain unavailable by design.",
    )

    doc.core_properties.title = "Vishwam LMS - Client Platform Intelligence Report"
    doc.core_properties.subject = "Client-facing platform intelligence (verified metrics only)"
    doc.core_properties.author = "Vishwam LMS"
    doc.core_properties.keywords = "platform intelligence, analytics, verified metrics"
    doc.save(OUT)
    print(OUT)

if __name__ == "__main__":
    main()
