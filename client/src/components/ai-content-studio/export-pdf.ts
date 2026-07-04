import html2pdf from "html2pdf.js";
import { aiStudioApi } from "@/lib/ai-content-studio-api";

export async function exportRecordToPdf(element: HTMLElement, recordId: string, title: string) {
  const safeTitle = (title || "content").replace(/[^\w\s-]/g, "").trim() || "content";
  const opt = {
    margin: [10, 10, 10, 10] as [number, number, number, number],
    filename: `${safeTitle}.pdf`,
    image: { type: "jpeg" as const, quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true, logging: false },
    jsPDF: { unit: "mm" as const, format: "a4" as const, orientation: "portrait" as const },
    pagebreak: { mode: ["avoid-all", "css", "legacy"] as const },
  };

  await html2pdf().set(opt).from(element).save();

  try {
    const blob = await html2pdf().set(opt).from(element).outputPdf("blob");
    await aiStudioApi.patchPdfMeta(recordId, {
      fileSizeBytes: blob.size,
      pageCount: 1,
    });
  } catch {
    /* metadata optional */
  }
}
