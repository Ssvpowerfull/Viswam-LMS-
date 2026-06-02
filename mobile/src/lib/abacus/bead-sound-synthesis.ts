export type NoiseBurstOptions = {
  frequency: number;
  q: number;
  gain: number;
  decay: number;
};

const SAMPLE_RATE = 44100;

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function uint8ToBase64(bytes: Uint8Array): string {
  if (typeof btoa !== 'undefined') {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      const slice = bytes.subarray(i, i + chunk);
      binary += String.fromCharCode(...slice);
    }
    return btoa(binary);
  }
  const Buf = (globalThis as { Buffer?: { from(b: Uint8Array): { toString(e: string): string } } })
    .Buffer;
  if (Buf) return Buf.from(bytes).toString('base64');
  throw new Error('Base64 encoding is not available');
}

/** Offline bandpass noise burst (matches Web Audio bead sounds). */
export function synthesizeNoiseBurstSamples(opts: NoiseBurstOptions): Float32Array {
  const { decay, frequency, gain: peakGain, q } = opts;
  const frameCount = Math.ceil(SAMPLE_RATE * decay);
  const raw = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    raw[i] = (Math.random() * 2 - 1) * peakGain;
  }

  const w0 = (2 * Math.PI * frequency) / SAMPLE_RATE;
  const alpha = Math.sin(w0) / (2 * q);
  const cosw0 = Math.cos(w0);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * cosw0) / a0;
  const a2 = (1 - alpha) / a0;

  const out = new Float32Array(frameCount);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < frameCount; i++) {
    const x0 = raw[i];
    const y0 = b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2;
    const t = i / SAMPLE_RATE;
    const env = Math.exp((-4.5 * t) / decay);
    out[i] = y0 * env;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

export function synthesizeNoiseBurstBase64(opts: NoiseBurstOptions): string {
  const samples = synthesizeNoiseBurstSamples(opts);
  const numChannels = 1;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const byteRate = SAMPLE_RATE * blockAlign;
  const dataSize = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return uint8ToBase64(new Uint8Array(buffer));
}
