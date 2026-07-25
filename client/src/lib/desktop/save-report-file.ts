import { isDesktopApp } from "@/lib/is-desktop-app";

export type SaveReportFileResult = {
  ok: boolean;
  cancelled?: boolean;
  filePath?: string;
  message?: string;
};

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

/** Save CSV/text — native Save dialog in desktop EXE, browser download elsewhere. */
export async function saveReportFile(
  filename: string,
  content: string,
  mime = "text/csv;charset=utf-8",
): Promise<SaveReportFileResult> {
  const name = filename.endsWith(".csv") ? filename : `${filename}.csv`;

  if (isDesktopApp() && window.viswamDesktop?.saveTextFile) {
    return window.viswamDesktop.saveTextFile(name, content, mime);
  }

  try {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not save file",
    };
  }
}

/** Save an in-memory .xlsx workbook — native Save dialog in desktop EXE, browser download elsewhere. */
export async function saveXlsxReportFile(
  filename: string,
  workbookBytes: Uint8Array,
): Promise<SaveReportFileResult> {
  const name = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;

  if (isDesktopApp() && window.viswamDesktop?.saveBinaryFile) {
    return window.viswamDesktop.saveBinaryFile(name, bytesToBase64(workbookBytes), XLSX_MIME);
  }

  try {
    const blob = new Blob([workbookBytes], { type: XLSX_MIME });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Could not save file",
    };
  }
}
