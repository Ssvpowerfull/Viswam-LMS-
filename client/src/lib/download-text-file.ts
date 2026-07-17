import { saveReportFile } from "@/lib/desktop/save-report-file";

/** Save CSV/text — native Save dialog in desktop EXE, browser download elsewhere. */
export async function downloadTextFile(
  filename: string,
  content: string,
  mime = "text/csv;charset=utf-8",
): Promise<{ ok: boolean; cancelled?: boolean; message?: string }> {
  return saveReportFile(filename, content, mime);
}
