from pathlib import Path

from PIL import Image
import pypdfium2 as pdfium
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase import pdfmetrics
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image as RLImage,
    KeepTogether,
)


ROOT = Path(r"E:\Vishwam LMS")
TMP = ROOT / "tmp" / "pdfs"
OUT = ROOT / "output" / "pdf"
SOURCE = Path(r"C:\Users\Asus\Downloads\RCP-1788499895660.pdf")
OUT.mkdir(parents=True, exist_ok=True)


def make_logo():
    logo_path = TMP / "vallunex_logo.png"
    doc = pdfium.PdfDocument(str(SOURCE))
    page = doc[0]
    rendered = page.render(scale=4).to_pil().convert("RGBA")
    # Crop only the supplied emblem, excluding the company name and receipt text.
    emblem = rendered.crop((220, 205, 385, 380))
    bbox = emblem.getbbox()
    if bbox:
        emblem = emblem.crop(bbox)
    # Remove near-white background for clean placement.
    px = emblem.load()
    for y in range(emblem.height):
        for x in range(emblem.width):
            r, g, b, a = px[x, y]
            if r > 245 and g > 245 and b > 245:
                px[x, y] = (255, 255, 255, 0)
    emblem.thumbnail((240, 240), Image.Resampling.LANCZOS)
    emblem.save(logo_path)
    return logo_path


def money(n):
    return f"INR {n:,.2f}"


def build_one(item, logo_path):
    path = OUT / item["filename"]
    doc = SimpleDocTemplate(
        str(path), pagesize=A4, rightMargin=18 * mm, leftMargin=18 * mm,
        topMargin=17 * mm, bottomMargin=17 * mm,
        title=f"Paid Receipt - {item['period']}",
        author="Vallunex Infrastructure",
        subject="Paid receipt issued by Vallunex Infrastructure",
    )

    styles = getSampleStyleSheet()
    navy = colors.HexColor("#172033")
    muted = colors.HexColor("#687386")
    gold = colors.HexColor("#B58A2A")
    pale = colors.HexColor("#F7F8FA")
    border = colors.HexColor("#DEE3EA")
    green = colors.HexColor("#287A45")

    body = ParagraphStyle("BodyCustom", parent=styles["BodyText"], fontName="Helvetica",
                          fontSize=9.5, leading=13, textColor=navy)
    small = ParagraphStyle("Small", parent=body, fontSize=8, leading=11, textColor=muted)
    label = ParagraphStyle("Label", parent=body, fontSize=8, textColor=muted, leading=10)
    value = ParagraphStyle("Value", parent=body, fontName="Helvetica-Bold", fontSize=10, leading=13)
    right_value = ParagraphStyle("RightValue", parent=value, alignment=2)
    paid = ParagraphStyle("Paid", parent=styles["Heading1"], fontName="Helvetica-Bold",
                          fontSize=16, leading=19, textColor=green, alignment=2)
    title = ParagraphStyle("Title", parent=styles["Heading1"], fontName="Helvetica-Bold",
                           fontSize=19, leading=23, textColor=navy)
    center_note = ParagraphStyle("CenterNote", parent=small, alignment=TA_CENTER,
                                 textColor=green, fontName="Helvetica-Bold")

    logo = RLImage(str(logo_path), width=19 * mm, height=19 * mm, kind="proportional")
    brand = Paragraph("<b>VI Vallunex Infrastructure</b><br/><font size='9' color='#687386'>Professional services</font>", body)
    header = Table([[logo, brand, Paragraph("PAID<br/><font size='8'>PAYMENT RECEIVED</font>", paid)]],
                   colWidths=[23 * mm, 99 * mm, 38 * mm])
    header.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
    ]))

    story = [header, Spacer(1, 11 * mm), Paragraph("Payment Receipt", title),
             Paragraph("Confirmation of payment received", small), Spacer(1, 8 * mm)]

    meta_data = [
        [Paragraph("RECEIPT ID", label), Paragraph("PAYMENT PERIOD", label), Paragraph("ISSUED ON", label)],
        [Paragraph(item["receipt_id"], value), Paragraph(item["period"], value), Paragraph(item["issued_on"], value)],
    ]
    meta = Table(meta_data, colWidths=[54 * mm, 54 * mm, 52 * mm])
    meta.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), pale),
        ("BOX", (0, 0), (-1, -1), 0.8, border),
        ("INNERGRID", (0, 0), (-1, -1), 0.5, border),
        ("TOPPADDING", (0, 0), (-1, 0), 7),
        ("BOTTOMPADDING", (0, 0), (-1, 0), 2),
        ("TOPPADDING", (0, 1), (-1, 1), 2),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 8),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
    ]))
    story += [meta, Spacer(1, 9 * mm)]

    parties = Table([
        [Paragraph("ISSUED BY", label), Paragraph("PREPARED FOR", label)],
        [Paragraph("<b>Vallunex Infrastructure</b>", body), Paragraph("<b>Viswam Edu Tech Pvt Ltd</b>", body)],
    ], colWidths=[80 * mm, 80 * mm])
    parties.setStyle(TableStyle([
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LINEBELOW", (0, 1), (-1, 1), 0.8, border),
        ("LEFTPADDING", (0, 0), (-1, -1), 0),
        ("RIGHTPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 1), (-1, 1), 8),
    ]))
    story += [parties, Spacer(1, 10 * mm)]

    line_items = Table([
        [Paragraph("DESCRIPTION", label), Paragraph("INVOICE REFERENCE", label), Paragraph("AMOUNT", label)],
        [Paragraph(f"Skill-hour services - {item['period']}", body), Paragraph(item["invoice"], value), Paragraph(money(item["amount"]), right_value)],
        ["", Paragraph("TOTAL", value), Paragraph(money(item["amount"]), right_value)],
    ], colWidths=[82 * mm, 42 * mm, 36 * mm])
    line_items.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), navy),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("BOX", (0, 0), (-1, -1), 0.8, border),
        ("INNERGRID", (0, 0), (-1, 1), 0.5, border),
        ("SPAN", (0, 2), (0, 2)),
        ("LINEABOVE", (1, 2), (-1, 2), 1.1, gold),
        ("TOPPADDING", (0, 0), (-1, -1), 9),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    story += [line_items, Spacer(1, 13 * mm)]

    note = Table([[Paragraph(
        "Payment received in full. This receipt has been issued by Vallunex Infrastructure for the invoice and payment period shown above.",
        center_note)]], colWidths=[160 * mm])
    note.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#F1FAF4")),
        ("BOX", (0, 0), (-1, -1), 0.8, colors.HexColor("#A9D4B7")),
        ("TOPPADDING", (0, 0), (-1, -1), 10),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
        ("LEFTPADDING", (0, 0), (-1, -1), 12),
        ("RIGHTPADDING", (0, 0), (-1, -1), 12),
    ]))
    story += [KeepTogether(note), Spacer(1, 9 * mm), Paragraph(
        "Amount is shown in Indian rupees (INR).", small)]

    def footer(canvas, _doc):
        canvas.saveState()
        canvas.setStrokeColor(border)
        canvas.line(18 * mm, 16 * mm, 192 * mm, 16 * mm)
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(muted)
        canvas.drawString(18 * mm, 11 * mm, "Vallunex Infrastructure | Payment receipt")
        canvas.drawRightString(192 * mm, 11 * mm, f"Page {_doc.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    return path


def main():
    logo = make_logo()
    items = [
        {"filename": "vallunex_paid_receipt_june_2026.pdf", "period": "June 2026", "issued_on": "30 June 2026", "invoice": "SKILLHOUR001", "amount": 41000, "receipt_id": "RCP-1784965827425"},
        {"filename": "vallunex_paid_receipt_july_2026.pdf", "period": "July 2026", "issued_on": "31 July 2026", "invoice": "SKILLHOUR002", "amount": 60850, "receipt_id": "RCP-17884999892815"},
        {"filename": "vallunex_paid_receipt_august_2026.pdf", "period": "August 2026", "issued_on": "31 August 2026", "invoice": "SKILLHOUR003", "amount": 75850, "receipt_id": "RCP-17884999895660"},
    ]
    for item in items:
        print(build_one(item, logo))


if __name__ == "__main__":
    main()
