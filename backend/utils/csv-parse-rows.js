import { cleanCsvCell } from './csv-encoding.js';

/**
 * Parse full CSV text into rows of cell strings (RFC 4180).
 * Handles quoted fields that span multiple lines and escaped double quotes.
 *
 * @param {string} csvText
 * @returns {string[][]}
 */
export function parseCsvRows(csvText) {
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;
  const text = String(csvText ?? '').replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        cell += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      row.push(cleanCsvCell(cell));
      cell = '';
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && nextChar === '\n') i++;
      row.push(cleanCsvCell(cell));
      cell = '';
      if (row.some((c) => c !== '')) {
        rows.push(row);
      }
      row = [];
    } else {
      cell += char;
    }
  }

  row.push(cleanCsvCell(cell));
  if (row.some((c) => c !== '')) {
    rows.push(row);
  }

  return rows;
}
