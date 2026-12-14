import { createAudioPlayer, setAudioModeAsync, type AudioMode, type AudioPlayer } from 'expo-audio';
import * as FileSystem from 'expo-file-system/legacy';
import type { NoiseBurstOptions } from './bead-sound-synthesis';
import { synthesizeNoiseBurstBase64 } from './bead-sound-synthesis';

const WOOD_OPTS: NoiseBurstOptions = {
  frequency: 800,
  q: 0.8,
  gain: 0.55,
  decay: 0.1,
};

const STONE_OPTS: NoiseBurstOptions = {
  frequency: 2000,
  q: 2.0,
  gain: 0.45,
  decay: 0.06,
};

const uriCache: Partial<Record<'wood' | 'stone', string>> = {};
let woodSound: AudioPlayer | null = null;
let stoneSound: AudioPlayer | null = null;
let preloadPromise: Promise<void> | null = null;

/**
 * V-S01: bead clicks are short UI sounds, so they mix with other audio instead of taking audio focus
 * ('doNotMix' paused the user's music on every tap). The full mode is set each time the abacus opens,
 * because the audio mode is app-wide and another screen (lesson audio) may have changed it.
 * V-S02: no background playback.
 */
const BEAD_AUDIO_MODE: AudioMode = {
  playsInSilentMode: true,
  interruptionMode: 'mixWithOthers',
  shouldPlayInBackground: false,
  shouldRouteThroughEarpiece: false,
  allowsRecording: false,
};

async function ensureAudioMode() {
  try {
    await setAudioModeAsync(BEAD_AUDIO_MODE);
  } catch (err) {
    // Expo Go / simulators can reject audio mode; the taps still play with the platform default.
    console.warn('[abacus] could not set bead audio mode', err);
  }
}

async function ensureSoundFile(key: 'wood' | 'stone', opts: NoiseBurstOptions): Promise<string> {
  const cached = uriCache[key];
  if (cached) return cached;

  const base64 = synthesizeNoiseBurstBase64(opts);
  const cacheDir = FileSystem.cacheDirectory;
  if (cacheDir) {
    const path = `${cacheDir}abacus-bead-${key}.wav`;
    await FileSystem.writeAsStringAsync(path, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    uriCache[key] = path;
    return path;
  }

  const dataUri = `data:audio/wav;base64,${base64}`;
  uriCache[key] = dataUri;
  return dataUri;
}

async function loadSound(key: 'wood' | 'stone', opts: NoiseBurstOptions): Promise<AudioPlayer> {
  const uri = await ensureSoundFile(key, opts);
  const player = createAudioPlayer({ uri }, { updateInterval: 100 });
  player.volume = 1;
  player.loop = false;
  return player;
}

/** Warm audio route so the first real bead tap is audible (iOS/Android). */
async function unlockSound(player: AudioPlayer) {
  try {
    player.volume = 0.01;
    player.play();
    player.pause();
    await player.seekTo(0);
    player.volume = 1;
  } catch {
    // Ignore unlock failures on simulators.
  }
}

function loadBeadSounds(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = (async () => {
      if (!woodSound) {
        woodSound = await loadSound('wood', WOOD_OPTS);
        await unlockSound(woodSound);
      }
      if (!stoneSound) {
        stoneSound = await loadSound('stone', STONE_OPTS);
        await unlockSound(stoneSound);
      }
    })().catch(() => {});
  }
  return preloadPromise;
}

/** Call when the abacus opens: sets the bead audio mode and warms both sounds. */
export function preloadBeadSounds(): Promise<void> {
  return Promise.all([ensureAudioMode(), loadBeadSounds()]).then(() => undefined);
}

async function playCached(key: 'wood' | 'stone', opts: NoiseBurstOptions) {
  try {
    await loadBeadSounds();
    const player = key === 'wood' ? woodSound : stoneSound;
    if (player?.isLoaded) {
      if (player.playing) {
        player.pause();
      }
      await player.seekTo(0);
      player.play();
      return;
    }
    await playFromFile(key, opts);
  } catch {
    await playFromFile(key, opts);
  }
}

async function playFromFile(key: 'wood' | 'stone', opts: NoiseBurstOptions) {
  try {
    await ensureAudioMode();
    const uri = await ensureSoundFile(key, opts);
    const player = createAudioPlayer({ uri });
    player.volume = 1;
    player.play();
    // Bead bursts last well under a second; release the one-off player afterwards.
    setTimeout(() => {
      try {
        player.remove();
      } catch {
        // Already released.
      }
    }, 1500);
  } catch {
    // Ignore playback errors (e.g. simulator without audio route).
  }
}

export function playWoodenClick() {
  void playCached('wood', WOOD_OPTS);
}

export function playStoneTap() {
  void playCached('stone', STONE_OPTS);
}

export function playBeadSound(direction: 'up' | 'down') {
  if (direction === 'up') playWoodenClick();
  else playStoneTap();
}
