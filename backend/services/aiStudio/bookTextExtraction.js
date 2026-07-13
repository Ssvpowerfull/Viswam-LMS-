import { geminiGenerateContent, resolveGeminiApiKey } from './geminiClient.js';
import { getAiStudioSettings } from './settingsService.js';

const OCR_PROMPT = `Extract ALL readable educational text from this document. Return plain text only — preserve headings, numbered lists, and paragraph breaks. Do not summarize or add commentary.`;

export async function extractPdfText(buffer) {
  const { PDFParse } = await import('pdf-parse');
  const parser = new PDFParse({ data: buffer });
  try {
    const result = await parser.getText();
    return {
      text: result.text || '',
      pages: result.total || 0,
      mimeType: 'application/pdf',
    };
  } finally {
    await parser.destroy().catch(() => {});
  }
}

export function extractTxtText(buffer) {
  return { text: buffer.toString('utf8'), pages: 1, mimeType: 'text/plain' };
}

export async function extractDocxText(buffer) {
  try {
    const AdmZip = (await import('adm-zip')).default;
    const zip = new AdmZip(buffer);
    const entry = zip.getEntry('word/document.xml');
    if (!entry) throw new Error('Invalid DOCX: missing document.xml');
    const xml = entry.getData().toString('utf8');
    const text = xml
      .replace(/<w:tab[^/]*\/>/g, '\t')
      .replace(/<w:br[^/]*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return { text, pages: 1, mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  } catch (err) {
    throw new Error(`DOCX extraction failed: ${err?.message || err}`);
  }
}

async function geminiOcrFromPdf(buffer) {
  const settings = await getAiStudioSettings();
  const provider = (settings.providers || []).find((p) => p.provider === 'gemini');
  const apiKey = resolveGeminiApiKey(provider);
  if (!apiKey) throw new Error('Gemini API key required for OCR fallback');
  const model = process.env.GEMINI_OCR_MODEL || 'gemini-3.5-flash';
  const base64 = buffer.toString('base64');
  const url = `${process.env.GEMINI_API_BASE_URL || 'https://generativelanguage.googleapis.com'}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{
        role: 'user',
        parts: [
          { text: OCR_PROMPT },
          { inlineData: { mimeType: 'application/pdf', data: base64 } },
        ],
      }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 },
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error?.message || `OCR failed ${res.status}`);
  const text = String((json?.candidates?.[0]?.content?.parts || []).map((p) => p?.text || '').join('')).trim();
  return text;
}

export async function extractTextFromUpload(buffer, mimeType, originalName = '') {
  const name = String(originalName || '').toLowerCase();
  let result;
  if (mimeType === 'application/pdf' || name.endsWith('.pdf')) {
    result = await extractPdfText(buffer);
  } else if (
    mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    name.endsWith('.docx')
  ) {
    result = await extractDocxText(buffer);
  } else if (mimeType === 'text/plain' || name.endsWith('.txt')) {
    result = extractTxtText(buffer);
  } else {
    throw new Error('Unsupported format. Upload PDF, DOCX, or TXT.');
  }

  let text = result.text || '';
  let requiresOcr = text.trim().length < 80;
  if (requiresOcr && (mimeType === 'application/pdf' || name.endsWith('.pdf')) && process.env.BOOK_OCR_FALLBACK !== 'false') {
    try {
      text = await geminiOcrFromPdf(buffer);
      requiresOcr = text.trim().length < 80;
    } catch (err) {
      console.warn('[book extract] OCR fallback failed:', err?.message || err);
    }
  }
  return { ...result, text, requiresOcr };
}

const HEADING_RE = /^(chapter\s+[\dIVXLC]+[\s.:)\-–—]*|unit\s+[\dIVXLC]+[\s.:)\-–—]*|part\s+[\dIVXLC]+[\s.:)\-–—]*|section\s+[\dIVXLC]+[\s.:)\-–—]*)/i;

export function splitIntoChapters(text) {
  const lines = String(text || '').split(/\r?\n/);
  const chapters = [];
  let current = { title: 'Introduction', lines: [] };

  for (const line of lines) {
    const trimmed = line.trim();
    if (HEADING_RE.test(trimmed) && current.lines.length > 20) {
      chapters.push({
        title: current.title,
        text: current.lines.join('\n').trim(),
        wordCount: current.lines.join(' ').split(/\s+/).filter(Boolean).length,
      });
      current = { title: trimmed, lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.lines.length) {
    chapters.push({
      title: current.title,
      text: current.lines.join('\n').trim(),
      wordCount: current.lines.join(' ').split(/\s+/).filter(Boolean).length,
    });
  }
  if (chapters.length === 1 && chapters[0].text.length > 500) {
    return [{ title: 'Full Book', text: chapters[0].text, wordCount: chapters[0].wordCount }];
  }
  return chapters.filter((c) => c.text.length > 0);
}

export function chunkChapterText(text, chapterMeta = {}, startIndex = 0) {
  const minWords = Number(process.env.BOOK_CHUNK_WORDS_MIN) || 500;
  const maxWords = Number(process.env.BOOK_CHUNK_WORDS_MAX) || 1000;
  const overlap = Number(process.env.BOOK_CHUNK_OVERLAP_WORDS) || 80;
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (!words.length) return [];

  const stride = Math.max(1, minWords - overlap);
  const chunks = [];
  let chunkIndex = startIndex;

  for (let i = 0; i < words.length; i += stride) {
    const slice = words.slice(i, i + maxWords);
    if (slice.length < 40 && chunks.length) continue;
    const content = slice.join(' ');
    chunks.push({
      chunkIndex,
      chapter: chapterMeta.title || '',
      topic: chapterMeta.topic || '',
      subtopic: chapterMeta.subtopic || '',
      content,
      wordCount: slice.length,
      tokenCount: Math.ceil(content.length / 4),
    });
    chunkIndex += 1;
    if (i + maxWords >= words.length) break;
  }
  return chunks;
}
