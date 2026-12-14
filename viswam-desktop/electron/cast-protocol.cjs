/**
 * S-03: minimal Google Cast v2 wire format (CastMessage protobuf + 4-byte length frame).
 * Hand-written to avoid the unmaintained castv2/protobufjs chain; only the 7 CastMessage fields exist.
 */

const NS = {
  connection: 'urn:x-cast:com.google.cast.tp.connection',
  heartbeat: 'urn:x-cast:com.google.cast.tp.heartbeat',
  receiver: 'urn:x-cast:com.google.cast.receiver',
  media: 'urn:x-cast:com.google.cast.media',
};

const MAX_FRAME_BYTES = 64 * 1024; // Cast caps messages at 64 KB; larger means a broken or hostile peer.

function encodeVarint(value) {
  const bytes = [];
  let v = value >>> 0;
  while (v > 0x7f) {
    bytes.push((v & 0x7f) | 0x80);
    v >>>= 7;
  }
  bytes.push(v);
  return Buffer.from(bytes);
}

function encodeStringField(field, value) {
  const data = Buffer.from(String(value), 'utf8');
  return Buffer.concat([encodeVarint((field << 3) | 2), encodeVarint(data.length), data]);
}

/** proto2 `required` enums: protocol_version and payload_type are always written, even when 0. */
function encodeMessage({ sourceId, destinationId, namespace, data }) {
  const payload = typeof data === 'string' ? data : JSON.stringify(data);
  return Buffer.concat([
    encodeVarint((1 << 3) | 0), encodeVarint(0), // protocol_version = CASTV2_1_0
    encodeStringField(2, sourceId),
    encodeStringField(3, destinationId),
    encodeStringField(4, namespace),
    encodeVarint((5 << 3) | 0), encodeVarint(0), // payload_type = STRING
    encodeStringField(6, payload),
  ]);
}

function frame(message) {
  const header = Buffer.alloc(4);
  header.writeUInt32BE(message.length, 0);
  return Buffer.concat([header, message]);
}

function readVarint(buf, offset) {
  let result = 0;
  let shift = 0;
  let pos = offset;
  while (pos < buf.length) {
    const byte = buf[pos++];
    result += (byte & 0x7f) * 2 ** shift;
    if ((byte & 0x80) === 0) return { value: result, next: pos };
    shift += 7;
    if (shift > 35) break;
  }
  throw new Error('Bad varint in Cast message');
}

function decodeMessage(buf) {
  const out = { sourceId: '', destinationId: '', namespace: '', payloadType: 0, data: null };
  let pos = 0;
  while (pos < buf.length) {
    const tag = readVarint(buf, pos);
    pos = tag.next;
    const field = Math.floor(tag.value / 8);
    const wire = tag.value & 7;
    if (wire === 0) {
      const v = readVarint(buf, pos);
      pos = v.next;
      if (field === 5) out.payloadType = v.value;
    } else if (wire === 2) {
      const len = readVarint(buf, pos);
      const end = len.next + len.value;
      if (end > buf.length) throw new Error('Truncated Cast message');
      const bytes = buf.subarray(len.next, end);
      pos = end;
      if (field === 2) out.sourceId = bytes.toString('utf8');
      else if (field === 3) out.destinationId = bytes.toString('utf8');
      else if (field === 4) out.namespace = bytes.toString('utf8');
      else if (field === 6) out.payloadUtf8 = bytes.toString('utf8');
    } else if (wire === 1) {
      pos += 8;
    } else if (wire === 5) {
      pos += 4;
    } else {
      throw new Error(`Unsupported wire type ${wire} in Cast message`);
    }
  }
  if (out.payloadUtf8 !== undefined) {
    try {
      out.data = JSON.parse(out.payloadUtf8);
    } catch {
      out.data = null; // binary/non-JSON payloads are not used by the media flow
    }
  }
  return out;
}

/** Splits a TCP stream into decoded messages; throws on oversize frames. */
function createFrameParser(onMessage) {
  let pending = Buffer.alloc(0);
  return (chunk) => {
    pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    while (pending.length >= 4) {
      const size = pending.readUInt32BE(0);
      if (size > MAX_FRAME_BYTES) throw new Error(`Cast frame too large (${size} bytes)`);
      if (pending.length < 4 + size) return;
      const body = pending.subarray(4, 4 + size);
      pending = pending.subarray(4 + size);
      onMessage(decodeMessage(body));
    }
  };
}

module.exports = { NS, encodeMessage, decodeMessage, frame, createFrameParser, MAX_FRAME_BYTES };
