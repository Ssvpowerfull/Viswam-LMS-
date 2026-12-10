import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');

const uploadsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'uploads', 'questions');

function multiply(m1, m2) {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const name = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(zlib.crc32(Buffer.concat([name, data])) >>> 0);
  return Buffer.concat([length, name, data, crc]);
}

function rawToPng(width, height, bytes, channels) {
  const lineSize = width * channels;
  const raw = Buffer.alloc((lineSize + 1) * height);
  const src = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.byteLength, lineSize * height));
  for (let y = 0; y < height; y += 1) {
    raw[(lineSize + 1) * y] = 0;
    src.copy(raw, (lineSize + 1) * y + 1, y * lineSize, (y + 1) * lineSize);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 4 ? 6 : 2;
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function imageFile(img) {
  const width = Number(img?.width) || 0;
  const height = Number(img?.height) || 0;
  const bytes = img?.data;
  if (!width || !height || !bytes || width * height < 800) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    return { ext: 'jpg', body: Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
  }
  const pixels = width * height;
  if (bytes.length >= pixels * 4) return { ext: 'png', body: rawToPng(width, height, bytes, 4) };
  if (bytes.length >= pixels * 3) return { ext: 'png', body: rawToPng(width, height, bytes, 3) };
  return null;
}

function readObject(store, id) {
  return new Promise((resolve) => {
    if (!store || typeof store.get !== 'function') {
      resolve(null);
      return;
    }
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value || null);
    };
    try {
      if (typeof store.has === 'function' && !store.has(id)) {
        finish(null);
        return;
      }
      store.get(id, finish);
    } catch {
      finish(null);
    }
    setTimeout(() => finish(null), 400);
  });
}

function linesOnPage(items) {
  const rows = [];
  for (const item of items || []) {
    const text = String(item?.str || '').trim();
    if (!text) continue;
    const y = Number(item?.transform?.[5]) || 0;
    const x = Number(item?.transform?.[4]) || 0;
    let row = rows.find((entry) => Math.abs(entry.y - y) < 4);
    if (!row) {
      row = { y, parts: [] };
      rows.push(row);
    }
    row.parts.push({ x, text });
  }
  return rows
    .map((row) => ({
      y: row.y,
      text: row.parts.sort((a, b) => a.x - b.x).map((part) => part.text).join(' ').replace(/\s+/g, ' ').trim(),
    }))
    .filter((row) => row.text);
}

function isQuestionStart(line) {
  return /^(?:q(?:uestion)?\s*)?\d{1,3}\s*[\.\)\:]\s+\S/i.test(line);
}

function questionNumber(line) {
  const match = line.match(/^(?:q(?:uestion)?\s*)?(\d{1,3})\s*[\.\)\:]/i);
  return match ? Number(match[1]) : 0;
}

async function pageFigures(page, pageNumber) {
  const [textContent, operators] = await Promise.all([
    page.getTextContent().catch(() => ({ items: [] })),
    page.getOperatorList().catch(() => null),
  ]);
  const anchors = linesOnPage(textContent.items)
    .filter((line) => isQuestionStart(line.text))
    .map((line) => ({ number: questionNumber(line.text), page: pageNumber, y: line.y }));

  const figures = [];
  if (!operators) return { anchors, figures };
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  for (let i = 0; i < operators.fnArray.length; i += 1) {
    const fn = operators.fnArray[i];
    const args = operators.argsArray[i];
    if (fn === pdfjs.OPS.save) stack.push(ctm.slice());
    else if (fn === pdfjs.OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === pdfjs.OPS.transform && Array.isArray(args)) {
      ctm = multiply(ctm, args);
    } else if (fn === pdfjs.OPS.paintImageXObject || fn === pdfjs.OPS.paintInlineImageXObject) {
      const displayW = Math.hypot(ctm[0], ctm[1]);
      const displayH = Math.hypot(ctm[2], ctm[3]);
      if (displayW < 28 || displayH < 28) continue;
      const yTop = Math.max(ctm[5], ctm[5] + ctm[3]);
      const yBottom = Math.min(ctm[5], ctm[5] + ctm[3]);
      const raw = fn === pdfjs.OPS.paintInlineImageXObject
        ? args?.[0]
        : (await readObject(page.objs, args?.[0])) || (await readObject(page.commonObjs, args?.[0]));
      const file = imageFile(raw);
      if (!file) continue;
      figures.push({ page: pageNumber, yTop, yBottom, ...file });
    }
  }
  return { anchors, figures };
}

/**
 * Save diagrams that sit with a numbered question and return URL lists keyed by question number.
 */
export async function imagesForExamQuestions(buffer, publicBase) {
  const doc = await pdfjs.getDocument({
    data: new Uint8Array(buffer),
    disableWorker: true,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise;
  const anchors = [];
  const figures = [];
  try {
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const found = await pageFigures(page, pageNumber);
      anchors.push(...found.anchors);
      figures.push(...found.figures);
    }
  } finally {
    await doc.destroy().catch(() => {});
  }

  fs.mkdirSync(uploadsDir, { recursive: true });
  const byNumber = new Map();
  for (const figure of figures) {
    const above = anchors
      .filter((anchor) => anchor.page === figure.page && anchor.y + 24 >= figure.yTop)
      .sort((a, b) => a.y - b.y);
    const owner = above[0];
    if (!owner?.number) continue;
    const filename = `question-${Date.now()}-${Math.round(Math.random() * 1e9)}.${figure.ext}`;
    fs.writeFileSync(path.join(uploadsDir, filename), figure.body);
    const url = `${String(publicBase || '').replace(/\/$/, '')}/uploads/questions/${filename}`;
    const list = byNumber.get(owner.number) || [];
    list.push(url);
    byNumber.set(owner.number, list);
  }
  return byNumber;
}
