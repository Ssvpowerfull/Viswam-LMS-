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
let audioModeReady = false;

async function ensureAudioMode() {
  if (audioModeReady) return;
  await Audio.setAudioModeAsync({
    playsInSilentModeIOS: true,
    interruptionModeIOS: InterruptionModeIOS.DoNotMix,
    interruptionModeAndroid: InterruptionModeAndroid.DoNotMix,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  });
  audioModeReady = true;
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
  void playFromFile('wood', WOOD_OPTS);
}

export function playStoneTap() {
  void playFromFile('stone', STONE_OPTS);
}

export function playBeadSound(direction: 'up' | 'down') {
  if (direction === 'up') playWoodenClick();
  else playStoneTap();
}
