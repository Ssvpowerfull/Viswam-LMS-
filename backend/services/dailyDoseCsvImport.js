import { parse } from 'csv-parse/sync';
import { cleanCsvCell } from '../utils/csv-encoding.js';
import { spreadsheetBufferToCsv } from '../utils/spreadsheet-to-csv.js';

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseRows(buffer, originalName) {
  let csvData;
  try {
    ({ csv: csvData } = spreadsheetBufferToCsv(buffer, originalName));
  } catch {
    csvData = buffer.toString('utf8');
  }
  return parse(csvData, {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_column_count: true,
  });
}

function normalizeHeader(h) {
  return String(h || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/[^a-z0-9_]/g, '');
}

function publishDateFromRow(row, rowNumber) {
  const raw = cleanCsvCell(
    row.publish_date || row.publisheddate || row.date || row.scheduled_date || '',
  );
  if (!raw) return '';
  const dateKey = DATE_KEY_RE.test(raw) ? raw : null;
  if (!dateKey) {
    throw new Error(`Row ${rowNumber}: publish date must be YYYY-MM-DD`);
  }
  return dateKey;
}

function detailPairsFromRow(row) {
  const fields = [];
  const directLabel = cleanCsvCell(row.subheading || row.label || row.field || '');
  const directDetails = cleanCsvCell(row.details || row.value || '');
  if (directLabel) {
    fields.push({ label: directLabel, details: directDetails });
  }
  for (let i = 2; i <= 12; i += 1) {
    const label = cleanCsvCell(row[`subheading${i}`] || row[`label${i}`] || row[`field${i}`]);
    const details = cleanCsvCell(row[`details${i}`] || row[`value${i}`]);
    if (label) fields.push({ label, details });
  }
  return fields;
}

/** Word CSV: publish_date, heading, word, subheading, details [, subheading2, details2, ...] */
export function parseWordDailyDoseCsv(buffer, originalName) {
  const rows = parseRows(buffer, originalName);
  return rows
    .map((raw, index) => {
      const row = {};
      for (const [k, v] of Object.entries(raw)) {
        row[normalizeHeader(k)] = cleanCsvCell(v);
      }
      const word = row.word || '';
      if (!word) return null;
      return {
        publishDate: publishDateFromRow(row, index + 2),
        heading: row.heading || '',
        word,
        detailFields: detailPairsFromRow(row),
      };
    })
    .filter(Boolean);
}

/** Question CSV: publish_date, question, answer [, think_seconds] */
export function parseQuestionDailyDoseCsv(buffer, originalName) {
  const rows = parseRows(buffer, originalName);
  return rows
    .map((raw, index) => {
      const row = {};
      for (const [k, v] of Object.entries(raw)) {
        row[normalizeHeader(k)] = cleanCsvCell(v);
      }
      const question = row.question || '';
      const answer = row.answer || '';
      if (!question || !answer) return null;
      const thinkRaw = Number(row.think_seconds || row.thinkseconds || row.think || 30);
      const thinkSeconds = Number.isFinite(thinkRaw)
        ? Math.min(300, Math.max(5, Math.round(thinkRaw)))
        : 30;
      return {
        publishDate: publishDateFromRow(row, index + 2),
        question,
        answer,
        thinkSeconds,
      };
    })
    .filter(Boolean);
}

export const WORD_CSV_TEMPLATE = `publish_date,heading,word,subheading,details,subheading2,details2
,Vocabulary,Serendipity,Meaning,Finding something good without looking for it,Example,She found the book by serendipity`;

export const QUESTION_CSV_TEMPLATE = `publish_date,question,answer,think_seconds
,What is the capital of France?,Paris,30
,Which planet is known as the Red Planet?,Mars,45`;
