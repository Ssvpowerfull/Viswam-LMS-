import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  findActiveCue,
  loadSubtitleCues,
  parseSubtitles,
  type SubtitleCue,
} from '@/src/lib/subtitles';
import { TV } from '@/src/theme/tv';

const SUBTITLES_PREF_KEY = 'ott.subtitles.enabled';

/** RN fetch cannot open file:// on Android — read offline sidecars from disk. */
async function loadCuesFromUri(uri: string): Promise<SubtitleCue[]> {
  if (uri.startsWith('file://')) {
    const text = await FileSystem.readAsStringAsync(uri);
    return parseSubtitles(text);
  }
  return loadSubtitleCues(uri);
}

type SubtitleState = {
  cues: SubtitleCue[];
  loading: boolean;
  error: string | null;
};

/**
 * Fetches and parses a sidecar subtitle file once per uri. Failure is
 * silent for the viewer (no captions) — the video itself must keep playing.
 */
export function useSubtitleCues(uri: string | null | undefined): SubtitleState {
  const [state, setState] = useState<SubtitleState>({ cues: [], loading: false, error: null });

  useEffect(() => {
    const target = String(uri || '').trim();
    if (!target) {
      setState({ cues: [], loading: false, error: null });
      return;
    }
    let cancelled = false;
    setState({ cues: [], loading: true, error: null });
    loadCuesFromUri(target)
      .then((cues) => {
        if (!cancelled) setState({ cues, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : 'Could not load subtitles';
        // eslint-disable-next-line no-console
        console.warn('[subtitles] load failed', target, message);
        setState({ cues: [], loading: false, error: message });
      });
    return () => {
      cancelled = true;
    };
  }, [uri]);

  return state;
}

/** Remembered on/off preference. Defaults to ON so a freshly attached file is seen. */
export function useSubtitlePreference(): [boolean, (next: boolean) => void] {
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(SUBTITLES_PREF_KEY)
      .then((v) => {
        if (!cancelled && v != null) setEnabled(v !== '0');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  const update = (next: boolean) => {
    setEnabled(next);
    AsyncStorage.setItem(SUBTITLES_PREF_KEY, next ? '1' : '0').catch(() => {});
  };
  return [enabled, update];
}

type Props = {
  cues: SubtitleCue[];
  positionSeconds: number;
  visible: boolean;
  /** Lift the caption above the bottom control bar while it is showing. */
  raised?: boolean;
};

/** Renders the active cue centred near the bottom of the video frame. */
export function SubtitleOverlay({ cues, positionSeconds, visible, raised = false }: Props) {
  const cue = useMemo(
    () => (visible && cues.length ? findActiveCue(cues, positionSeconds) : null),
    [cues, positionSeconds, visible],
  );
  if (!cue) return null;
  return (
    <View
      style={[styles.wrap, raised && styles.wrapRaised]}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.text} numberOfLines={3}>
        {cue.text}
      </Text>
    </View>
  );
}

const baseFont = Platform.isTV ? Math.round(18 * TV.fontScale) : 16;

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: Platform.isTV ? 36 : 22,
    alignItems: 'center',
    paddingHorizontal: 24,
    // Above the video, below the control chrome (OttPlaybackControls root is 200).
    zIndex: 150,
    elevation: 150,
  },
  wrapRaised: {
    bottom: Platform.isTV ? 110 : 84,
  },
  text: {
    color: '#fff',
    fontSize: baseFont,
    lineHeight: Math.round(baseFont * 1.35),
    fontWeight: '600',
    textAlign: 'center',
    backgroundColor: 'rgba(0,0,0,0.62)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    overflow: 'hidden',
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
    maxWidth: '92%',
  },
});
