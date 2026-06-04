import type { NoiseBurstOptions } from './bead-sound-synthesis';

let audioCtx: AudioContext | null = null;
let preloadPromise: Promise<void> | null = null;

async function getAudioContext(): Promise<AudioContext | null> {
  if (typeof window === 'undefined') return null;
  const W = window as Window & { webkitAudioContext?: typeof AudioContext };
  const AudioCtx = window.AudioContext ?? W.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!audioCtx) audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }
  return audioCtx;
}

export function preloadBeadSounds(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = getAudioContext().then(() => {});
  }
  return preloadPromise;
}

async function playNoiseBurst(opts: NoiseBurstOptions) {
  const ctx = await getAudioContext();
  if (!ctx) return;

  const { decay, frequency, gain: peakGain, q } = opts;
  const frameCount = Math.ceil(ctx.sampleRate * decay);
  const buffer = ctx.createBuffer(1, frameCount, ctx.sampleRate);
  const channel = buffer.getChannelData(0);
  for (let i = 0; i < frameCount; i++) {
    channel[i] = Math.random() * 2 - 1;
  }

  const source = ctx.createBufferSource();
  source.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = frequency;
  filter.Q.value = q;

  const gain = ctx.createGain();
  const now = ctx.currentTime;
  gain.gain.setValueAtTime(peakGain, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + decay);

  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);

  source.start(now);
  source.stop(now + decay + 0.02);
}

export function playWoodenClick() {
  void preloadBeadSounds().then(() =>
    playNoiseBurst({ frequency: 800, q: 0.8, gain: 0.55, decay: 0.1 }),
  );
}

export function playStoneTap() {
  void preloadBeadSounds().then(() =>
    playNoiseBurst({ frequency: 2000, q: 2.0, gain: 0.45, decay: 0.06 }),
  );
}

export function playBeadSound(direction: 'up' | 'down') {
  if (direction === 'up') playWoodenClick();
  else playStoneTap();
}
