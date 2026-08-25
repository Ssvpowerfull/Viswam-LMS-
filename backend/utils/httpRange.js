import fs from 'fs';

/**
 * Parse a single `Range: bytes=a-b` header against a known size.
 *
 * Multi-range requests are ignored (treated as a full-body request) - video players
 * and expo-file-system download resumes only ever ask for one contiguous range.
 *
 * Returns `null` when the header is absent/unparseable (caller should send 200),
 * `{ unsatisfiable: true }` when it falls outside the file (caller should send 416),
 * otherwise the resolved inclusive `{ start, end }`.
 */
export function parseByteRange(rangeHeader, size) {
  const raw = String(rangeHeader || '').trim();
  const total = Number(size);
  if (!raw || !Number.isFinite(total) || total <= 0) return null;

  const match = /^bytes=(\d*)-(\d*)$/i.exec(raw);
  if (!match) return null;
  const [, startRaw, endRaw] = match;
  if (!startRaw && !endRaw) return null;

  let start;
  let end;
  if (!startRaw) {
    // Suffix form: `bytes=-N` means the last N bytes.
    const suffix = parseInt(endRaw, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return { unsatisfiable: true, size: total };
    start = Math.max(0, total - suffix);
    end = total - 1;
  } else {
    start = parseInt(startRaw, 10);
    end = endRaw ? parseInt(endRaw, 10) : total - 1;
  }

  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  if (start < 0 || start >= total) return { unsatisfiable: true, size: total };
  end = Math.min(end, total - 1);
  if (end < start) return { unsatisfiable: true, size: total };

  return { start, end, size: total, unsatisfiable: false };
}

/** `Content-Range: bytes <start>-<end>/<size>` for a 206 response. */
export function contentRangeHeader(start, end, size) {
  return `bytes ${start}-${end}/${size}`;
}

/**
 * Stream a local file honouring the request's `Range` header.
 *
 * Range support is not cosmetic here: expo-file-system resumes an interrupted
 * download by appending the response body to the bytes already on disk. A server
 * that advertises `Accept-Ranges` but replies 200 with the whole file produces a
 * silently corrupted MP4 (partial head + full file), which plays until the splice
 * and then glitches / breaks seeking. Always answer 206 for a ranged request.
 */
export function streamLocalFileWithRange(req, res, filePath, options = {}) {
  const { contentType = 'application/octet-stream', size } = options;
  const total = Number.isFinite(Number(size)) ? Number(size) : fs.statSync(filePath).size;
  const range = parseByteRange(req?.headers?.range, total);

  res.setHeader('Content-Type', contentType);
  res.setHeader('Accept-Ranges', 'bytes');

  if (range?.unsatisfiable) {
    res.setHeader('Content-Range', `bytes */${total}`);
    res.statusCode = 416;
    res.end();
    return Promise.resolve();
  }

  const start = range ? range.start : 0;
  const end = range ? range.end : total - 1;

  res.setHeader('Content-Length', end - start + 1);
  if (range) {
    res.setHeader('Content-Range', contentRangeHeader(start, end, total));
    res.statusCode = 206;
  } else {
    res.statusCode = 200;
  }

  return new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', reject);
    stream.on('end', resolve);
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  });
}
