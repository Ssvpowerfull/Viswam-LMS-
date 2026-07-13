import {
  catalogSubjectFilterLabel,
  extractClassNumberFromSubjectName,
  extractPlainSubjectName,
  resolveCatalogSubjectName,
} from "@/lib/subject-names";

export type PdfCatalogRow = {
  _id: string;
  title?: string;
  type?: string;
  fileUrl?: string;
  classNumber?: string;
  board?: string;
  topic?: string;
  chapter?: string;
  description?: string;
  subject?: { name?: string; classNumber?: string; board?: string };
};

const WEAK_TITLES = new Set(["n", "text", "pdf", "untitled", "file", "new", "doc", "test"]);

function isWeakContentTitle(title: string) {
  const t = title.trim();
  if (!t) return true;
  if (t.length <= 2) return true;
  return WEAK_TITLES.has(t.toLowerCase());
}

function titleFromFileUrl(fileUrl?: string) {
  const raw = String(fileUrl || "").trim();
  if (!raw) return "";
  const segment = raw.split("/").pop()?.split("?")[0] || "";
  const decoded = decodeURIComponent(segment);
  const withoutExt = decoded.replace(/\.(pdf|docx?|txt)$/i, "");
  const cleaned = withoutExt.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned || isWeakContentTitle(cleaned)) return "";
  return cleaned
    .split(" ")
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ""))
    .join(" ");
}

function inferSubjectFromRow(row: PdfCatalogRow) {
  const text = `${row.title || ""} ${row.description || ""} ${row.topic || ""} ${row.chapter || ""}`.toLowerCase();
  if (/ganita|mathematics|maths|\bmath\b/.test(text)) return "Mathematics";
  if (/science|curiosity|physics|chemistry|biology/.test(text)) return "Science";
  if (/english/.test(text)) return "English";
  if (/social|history|geography/.test(text)) return "Social Studies";
  if (/hindi/.test(text)) return "Hindi";
  if (/telugu/.test(text)) return "Telugu";
  return "";
}

export function resolvePdfCatalogDisplay(row: PdfCatalogRow) {
  const chapter = String(row.chapter || "").trim();
  const topic = String(row.topic || "").trim();
  const description = String(row.description || "").trim();
  const rawTitle = String(row.title || "").trim();
  const fromFile = titleFromFileUrl(row.fileUrl);

  let title = rawTitle;
  if (isWeakContentTitle(rawTitle)) {
    title =
      (chapter && !isWeakContentTitle(chapter) ? chapter : "") ||
      (topic && !isWeakContentTitle(topic) ? topic : "") ||
      (description && !isWeakContentTitle(description) ? description : "") ||
      fromFile ||
      rawTitle ||
      "Untitled PDF";
  }

  const subjectRaw = resolveCatalogSubjectName({
    title: row.title,
    subject: row.subject,
  });
  const subjectPlain =
    extractPlainSubjectName(subjectRaw) ||
    inferSubjectFromRow(row) ||
    "General";
  const subjectName = catalogSubjectFilterLabel(subjectPlain) || subjectPlain;

  const classNumber =
    (row.classNumber != null && String(row.classNumber).trim() !== ""
      ? String(row.classNumber).trim()
      : "") ||
    (row.subject?.classNumber != null && String(row.subject.classNumber).trim() !== ""
      ? String(row.subject.classNumber).trim()
      : "") ||
    extractClassNumberFromSubjectName(subjectRaw) ||
    extractClassNumberFromSubjectName(row.subject?.name || "") ||
    "";

  const metaParts = [
    row.type || "PDF",
    classNumber ? `Class ${classNumber}` : "",
    subjectName,
    chapter && chapter !== title ? chapter : "",
    topic && topic !== title && topic !== chapter ? topic : "",
  ].filter(Boolean);

  return {
    title,
    subjectName,
    classNumber,
    subtitle: metaParts.join(" · "),
  };
}
