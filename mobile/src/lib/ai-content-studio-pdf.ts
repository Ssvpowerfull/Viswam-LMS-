import type { AiGenerationRecord } from '@/src/lib/ai-content-studio-api';
import { savePdfToDevice } from '@/src/lib/save-pdf-download';
import {
  labelDifficulty,
  labelExamFrequency,
  labelImportance,
  normalizeKeyPoint,
  sortKeyPoints,
  type KeyPoint,
} from '@/src/lib/key-points-types';
import { formatCorrectAnswer, normalizeQaType, qaTypeLabel } from '@/src/lib/smart-qa-types';

function esc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(value: string): string {
  return (
    value
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 72) || 'ai-content'
  );
}

function markdownToHtml(md: string): string {
  const lines = md.split('\n');
  const out: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      closeList();
      continue;
    }
    if (line.startsWith('# ')) {
      closeList();
      out.push(`<h1>${inlineMd(line.slice(2))}</h1>`);
      continue;
    }
    if (line.startsWith('## ')) {
      closeList();
      out.push(`<h2>${inlineMd(line.slice(3))}</h2>`);
      continue;
    }
    if (line.startsWith('- ')) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${inlineMd(line.slice(2))}</li>`);
      continue;
    }
    closeList();
    out.push(`<p>${inlineMd(line)}</p>`);
  }
  closeList();
  return out.join('\n');
}

function inlineMd(text: string): string {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>');
}

function structuredToMarkdown(data: Record<string, unknown>): string {
  const title = String(data.title || 'Untitled');
  const lines = [`# ${title}`];

  const points = Array.isArray(data.points) ? (data.points as KeyPoint[]) : [];
  if (points.length) {
    for (const p of sortKeyPoints(points.map((pt, i) => normalizeKeyPoint(pt, i)))) {
      lines.push(
        '',
        `## ${p.pointNumber != null ? `${p.pointNumber}. ` : ''}${p.title || 'Key point'}`,
      );
      if (p.description) lines.push(p.description);
      if (p.importance) lines.push(`*Importance:* ${labelImportance(p.importance)}`);
      if (p.examFrequency) lines.push(`*Exam frequency:* ${labelExamFrequency(p.examFrequency)}`);
      if (p.difficulty) lines.push(`*Difficulty:* ${labelDifficulty(p.difficulty)}`);
      if (p.rememberTip) lines.push(`*Remember:* ${p.rememberTip}`);
      if (p.example) lines.push(`*Example:* ${p.example}`);
      if (p.relatedConcept) lines.push(`*Related:* ${p.relatedConcept}`);
    }
    return lines.join('\n');
  }

  const questions = Array.isArray(data.questions) ? data.questions : [];
  if (questions.length) {
    for (const [i, q] of questions.entries()) {
      const row = q as Record<string, unknown>;
      const type = normalizeQaType(String(row.type || ''));
      lines.push('', `## Question ${i + 1} (${qaTypeLabel(type)})`);
      if (row.difficulty) lines.push(`*Difficulty:* ${row.difficulty}`);
      if (row.caseText) lines.push(`**Case:** ${row.caseText}`);
      if (row.assertion) lines.push(`**Assertion (A):** ${row.assertion}`);
      if (row.reason) lines.push(`**Reason (R):** ${row.reason}`);
      if (row.question) lines.push(`**Q:** ${row.question}`);
      if (Array.isArray(row.options)) {
        for (const opt of row.options as string[]) lines.push(`- ${opt}`);
      }
      if (Array.isArray(row.pairs)) {
        for (const pair of row.pairs as Array<{ left?: string; right?: string }>) {
          lines.push(`- ${pair.left || ''} → ${pair.right || ''}`);
        }
      }
      if (row.correctAnswer) lines.push(`**Answer:** ${formatCorrectAnswer(row.correctAnswer as string | string[])}`);
      if (Array.isArray(row.rubricPoints)) {
        lines.push('*Rubric:*');
        for (const p of row.rubricPoints as string[]) lines.push(`- ${p}`);
      }
      if (row.explanation) lines.push(`*Explanation:* ${row.explanation}`);
    }
    return lines.join('\n');
  }

  const sections = Array.isArray(data.sections) ? data.sections : [];
  for (const s of sections) {
    const row = s as { heading?: string; body?: string; id?: string };
    lines.push('', `## ${row.heading || row.id?.replace(/_/g, ' ') || 'Section'}`);
    if (row.body) lines.push(row.body);
  }
  return lines.join('\n');
}

const PDF_STYLES = `
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
    color: #0f172a;
    font-size: 11px;
    line-height: 1.55;
    margin: 0;
    padding: 24px;
  }
  h1 { font-size: 22px; margin: 0 0 8px; color: #0f172a; }
  h2 {
    font-size: 14px;
    margin: 20px 0 8px;
    color: #1e293b;
    border-bottom: 2px solid #7c3aed;
    padding-bottom: 4px;
  }
  p { margin: 0 0 8px; white-space: pre-wrap; }
  ul { margin: 0 0 10px 18px; padding: 0; }
  li { margin-bottom: 4px; }
  .meta { color: #64748b; font-size: 10px; margin-bottom: 4px; }
  .badge {
    display: inline-block;
    margin-top: 8px;
    padding: 4px 10px;
    border-radius: 999px;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    color: #065f46;
    font-size: 10px;
    font-weight: 600;
  }
  .footer {
    margin-top: 24px;
    padding-top: 12px;
    border-top: 1px solid #e2e8f0;
    color: #94a3b8;
    font-size: 9px;
  }
`;

export function buildAiContentStudioPdfHtml(record: AiGenerationRecord): string {
  const md =
    record.markdown?.trim() ||
    structuredToMarkdown((record.structuredContent || {}) as Record<string, unknown>);
  const bodyHtml = markdownToHtml(md);

  const metaParts = [
    record.toolName || record.tool,
    record.classNumber ? `Class ${record.classNumber}` : '',
    record.subject,
    record.topic,
    record.subtopic,
  ].filter(Boolean);

  const grounding =
    record.bookTextUsed === true
      ? `Book-grounded · ${record.ragChunkCount ?? 0} chunk(s) used`
      : 'Not book-grounded';

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><style>${PDF_STYLES}</style></head>
<body>
  <div class="meta">${esc(metaParts.join(' · '))}</div>
  ${bodyHtml}
  <div class="badge">${esc(grounding)}</div>
  <div class="footer">Viswam LMS · AI Content Studio · Generated ${esc(new Date().toLocaleString())}</div>
</body>
</html>`;
}

export async function exportAiContentRecordPdf(record: AiGenerationRecord): Promise<void> {
  const html = buildAiContentStudioPdfHtml(record);
  const filename = `${slugify(record.title || record.toolName || 'ai-content')}.pdf`;
  await savePdfToDevice(filename, html, `Save ${record.title || 'content'}`);
}
