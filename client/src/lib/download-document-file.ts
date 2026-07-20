import { getContentDownloadProxyUrl } from "@/lib/api-config";
import { isDesktopApp } from "@/lib/is-desktop-app";

function documentExtension(fileUrl: string, title?: string): string {
  const sources = [fileUrl, title || ""];
  for (const src of sources) {
    const m = String(src).match(/\.(pdf|xlsx|xls|ods|csv|docx?|pptx?)(\?|$|\s)/i);
    if (m) return `.${m[1].toLowerCase()}`;
  }
  return ".pdf";
}

function downloadFilename(title: string, fileUrl: string): string {
  const safeTitle = title?.trim() || "document";
  const ext = documentExtension(fileUrl, safeTitle);
  if (safeTitle.toLowerCase().endsWith(ext)) return safeTitle;
  if (/\.[a-z0-9]+$/i.test(safeTitle)) return safeTitle;
  return `${safeTitle}${ext}`;
}

/** Download spreadsheet/office docs — native Save + open in EXE; browser tab elsewhere. */
export async function downloadDocumentFile(
  fileUrl: string,
  title?: string,
): Promise<{ ok: boolean; cancelled?: boolean; message?: string }> {
  const filename = downloadFilename(title || "document", fileUrl);
  const url = getContentDownloadProxyUrl(fileUrl, filename);
  if (!url) return { ok: false, message: "Missing file URL" };

  if (isDesktopApp() && window.viswamDesktop?.saveBinaryFromUrl) {
    return window.viswamDesktop.saveBinaryFromUrl(url, filename);
  }

  window.open(url, "_blank", "noopener,noreferrer");
  return { ok: true };
}
