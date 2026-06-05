import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from 'expo-av';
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
let woodSound: Audio.Sound | null = null;
let stoneSound: Audio.Sound | null = null;
let audioModeReady = false;
let preloadPromise: Promise<void> | null = null;

async function ensureAudioMode() {
  if (audioModeReady) return;
  try {
    await Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      interruptionModeIOS: InterruptionModeIOS.DoNotMix,
      interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
      shouldDuckAndroid: true,
      playThroughEarpieceAndroid: false,
    });
    audioModeReady = true;
  } catch {
    // Expo Go / simulators may fail audio mode or keep-awake setup.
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

async function loadSound(key: 'wood' | 'stone', opts: NoiseBurstOptions): Promise<Audio.Sound> {
  const uri = await ensureSoundFile(key, opts);
  const { sound } = await Audio.Sound.createAsync(
    { uri },
    { shouldPlay: false, volume: 1, isLooping: false },
  );
  return sound;
}

/** Warm audio route so the first real bead tap is audible (iOS/Android). */
async function unlockSound(sound: Audio.Sound) {
  try {
    await sound.setVolumeAsync(0.01);
    await sound.playAsync();
    await sound.stopAsync();
    await sound.setPositionAsync(0);
    await sound.setVolumeAsync(1);
  } catch {
    // Ignore unlock failures on simulators.
  }
}

export function preloadBeadSounds(): Promise<void> {
  if (!preloadPromise) {
    preloadPromise = (async () => {
      await ensureAudioMode();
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

async function playCached(key: 'wood' | 'stone', opts: NoiseBurstOptions) {
  try {
    await preloadBeadSounds();
    const sound = key === 'wood' ? woodSound : stoneSound;
    if (sound) {
      const status = await sound.getStatusAsync();
      if (status.isLoaded) {
        if (status.isPlaying) {
          await sound.stopAsync();
        }
        await sound.setPositionAsync(0);
        await sound.playAsync();
        return;
      }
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
    const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: true, volume: 1 });
    sound.setOnPlaybackStatusUpdate((status) => {
      if (status.isLoaded && status.didJustFinish) {
        void sound.unloadAsync();
      }
    });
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
