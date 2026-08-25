import * as FileSystem from 'expo-file-system/legacy';

/**
 * Structural sanity check for a downloaded MP4.
 *
 * A resumed download that was answered with a full body instead of a 206 slice
 * leaves `partial head + whole file` on disk. That file still starts with a valid
 * `ftyp`/`moov`, so it opens and plays — until playback reaches the splice, where
 * every sample offset in `moov` is suddenly wrong. The symptoms are exactly what
 * users report: glitching after a seek and a timeline that jumps around.
 *
 * Walking the top-level box chain catches it: a healthy file's boxes tile the file
 * end-to-end, a spliced or truncated one does not.
 */

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Enough for a 64-bit box header (`size` + `type` + `largesize`). */
const BOX_HEADER_BYTES = 16;

/** Fragmented MP4s repeat `moof`/`mdat`; stop walking once the file is clearly sane. */
const MAX_BOXES_SCANNED = 4096;

/** Smallest file we will treat as a real lesson video. */
const MIN_PLAUSIBLE_BYTES = 64_000;

export type Mp4IntegrityResult = {
  ok: boolean;
  /** Machine-readable reason, empty when `ok`. */
  reason: string;
  bytes: number;
};

function decodeBase64(input: string): Uint8Array {
  const clean = input.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let outIndex = 0;
  let buffer = 0;
  let bits = 0;

  for (let i = 0; i < clean.length; i += 1) {
    const value = B64_ALPHABET.indexOf(clean[i]);
    if (value < 0) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[outIndex] = (buffer >> bits) & 0xff;
      outIndex += 1;
    }
  }

  return out.subarray(0, outIndex);
}

async function readBytesAt(uri: string, position: number, length: number): Promise<Uint8Array> {
  const base64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
    position,
    length,
  });
  return decodeBase64(base64);
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] * 0x1000000 +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readUint64(bytes: Uint8Array, offset: number): number {
  // MP4 largesize is 64-bit; lesson videos never exceed 2^53 so a double is exact.
  return readUint32(bytes, offset) * 0x100000000 + readUint32(bytes, offset + 4);
}

function readBoxType(bytes: Uint8Array, offset: number): string {
  let type = '';
  for (let i = offset; i < offset + 4; i += 1) {
    type += String.fromCharCode(bytes[i]);
  }
  return type;
}

/** Box types are four printable ASCII characters — anything else means we are lost. */
function isPlausibleBoxType(type: string): boolean {
  return /^[\x20-\x7e]{4}$/.test(type);
}

/** Top-level boxes a well-formed ISO-BMFF file can legitimately open with. */
const ISO_BMFF_OPENING_BOXES = new Set(['ftyp', 'styp', 'free', 'skip', 'wide', 'moov', 'mdat']);

/**
 * Verify a downloaded MP4 tiles cleanly from `ftyp` to EOF and carries a `moov`.
 * Reads a few dozen bytes per top-level box, so it stays cheap on multi-GB files.
 */
export async function verifyMp4File(uri: string): Promise<Mp4IntegrityResult> {
  let bytes = 0;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (!info.exists) return { ok: false, reason: 'missing', bytes: 0 };
    bytes = 'size' in info && typeof info.size === 'number' ? info.size : 0;
  } catch {
    return { ok: false, reason: 'unreadable', bytes: 0 };
  }

  if (bytes < MIN_PLAUSIBLE_BYTES) return { ok: false, reason: 'too-small', bytes };

  // Only ISO-BMFF files (MP4/MOV/M4V) have a box chain to walk. Anything else -
  // WebM, Matroska - is out of scope here, so pass it rather than reject a format
  // this check was never meant to judge.
  try {
    const magic = await readBytesAt(uri, 0, BOX_HEADER_BYTES);
    if (magic.length < 8 || !ISO_BMFF_OPENING_BOXES.has(readBoxType(magic, 4))) {
      return { ok: true, reason: 'not-iso-bmff', bytes };
    }
  } catch {
    return { ok: false, reason: 'unreadable', bytes };
  }

  let offset = 0;
  let boxesScanned = 0;
  let sawFtyp = false;
  let sawMoov = false;
  let sawMediaData = false;

  while (offset < bytes && boxesScanned < MAX_BOXES_SCANNED) {
    const remaining = bytes - offset;
    if (remaining < 8) return { ok: false, reason: 'trailing-bytes', bytes };

    let header: Uint8Array;
    try {
      header = await readBytesAt(uri, offset, Math.min(BOX_HEADER_BYTES, remaining));
    } catch {
      return { ok: false, reason: 'unreadable', bytes };
    }
    if (header.length < 8) return { ok: false, reason: 'unreadable', bytes };

    const type = readBoxType(header, 4);
    if (!isPlausibleBoxType(type)) return { ok: false, reason: 'bad-box-type', bytes };

    // Only the first box tells us this is an MP4 at all; some muxers emit a
    // leading `free`/`skip` pad before it.
    if (!sawFtyp && boxesScanned >= 3 && type !== 'ftyp') {
      return { ok: false, reason: 'no-ftyp', bytes };
    }

    let size = readUint32(header, 0);
    if (size === 1) {
      if (header.length < 16) return { ok: false, reason: 'unreadable', bytes };
      size = readUint64(header, 8);
    } else if (size === 0) {
      // `size === 0` means "runs to end of file" — only legal for the last box.
      size = remaining;
    }

    if (size < 8 || size > remaining) return { ok: false, reason: 'box-overruns-file', bytes };

    if (type === 'ftyp') sawFtyp = true;
    if (type === 'moov') sawMoov = true;
    if (type === 'mdat' || type === 'moof') sawMediaData = true;

    offset += size;
    boxesScanned += 1;
  }

  if (!sawFtyp) return { ok: false, reason: 'no-ftyp', bytes };
  if (!sawMoov) return { ok: false, reason: 'no-moov', bytes };
  if (!sawMediaData) return { ok: false, reason: 'no-mdat', bytes };
  // Hit the scan cap on a file that has looked healthy the whole way — accept it.
  if (boxesScanned >= MAX_BOXES_SCANNED) return { ok: true, reason: '', bytes };
  if (offset !== bytes) return { ok: false, reason: 'trailing-bytes', bytes };

  return { ok: true, reason: '', bytes };
}
