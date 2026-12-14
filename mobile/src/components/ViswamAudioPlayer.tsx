import { useEffect, useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioMode } from 'expo-audio';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '@/src/theme';
import { noteModuleUsagePlayback } from '@/src/hooks/use-module-usage-tracker';

type Props = {
  uri: string;
  title?: string;
  style?: object;
};

function formatMs(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Lesson audio takes audio focus (other apps' music pauses while it plays).
 * V-S02 (company, 11 Dec 2026): no background or lock-screen audio. With shouldPlayInBackground false,
 * expo-audio pauses playback when the app leaves the foreground and stops it when the app is closed;
 * `enableBackgroundPlayback: false` in app.config.ts keeps the iOS background-audio capability off.
 */
const LESSON_AUDIO_MODE: AudioMode = {
  playsInSilentMode: true,
  interruptionMode: 'doNotMix',
  shouldPlayInBackground: false,
  shouldRouteThroughEarpiece: false,
  allowsRecording: false,
};

/** Portrait-friendly audio playback - does not lock landscape. */
export function ViswamAudioPlayer({ uri, title, style }: Props) {
  const source = useMemo(() => ({ uri }), [uri]);
  const player = useAudioPlayer(source, { updateInterval: 250 });
  const status = useAudioPlayerStatus(player);

  useEffect(() => {
    // The audio mode is app-wide, so set all of it here rather than inherit the abacus or another screen's.
    void setAudioModeAsync(LESSON_AUDIO_MODE).catch((err) => {
      console.warn('[audio] could not set lesson audio mode', err);
    });
  }, []);

  const error = status.error;
  const loading = !status.isLoaded && !error;
  const playing = status.playing;
  const durationMs = (status.duration || 0) * 1000;
  const positionMs = (status.currentTime || 0) * 1000;

  useEffect(() => {
    noteModuleUsagePlayback(playing);
    return () => noteModuleUsagePlayback(false);
  }, [playing]);

  const togglePlay = async () => {
    if (!status.isLoaded) return;
    if (status.playing) {
      player.pause();
      return;
    }
    if (status.duration > 0 && status.currentTime >= status.duration - 0.25) {
      await player.seekTo(0);
    }
    player.play();
  };

  if (loading) {
    return (
      <View style={[styles.root, style]}>
        <ActivityIndicator color={colors.emerald} />
        <Text style={styles.meta}>Loading audio…</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={[styles.root, style]}>
        <Ionicons name="alert-circle-outline" size={28} color="#f87171" />
        <Text style={styles.error}>{error || 'Could not load audio'}</Text>
      </View>
    );
  }

  const progress = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;

  return (
    <View style={[styles.root, style]}>
      <Ionicons name="musical-notes" size={36} color={colors.emerald} />
      {title ? (
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
      ) : null}
      <Pressable style={styles.playBtn} onPress={() => void togglePlay()} accessibilityRole="button">
        <Ionicons name={playing ? 'pause' : 'play'} size={28} color={colors.navy} />
      </Pressable>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${progress * 100}%` }]} />
      </View>
      <Text style={styles.meta}>
        {formatMs(positionMs)} / {formatMs(durationMs)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: '#0f172a',
  },
  title: {
    color: '#fff',
    fontWeight: '600',
    textAlign: 'center',
    fontSize: 16,
  },
  playBtn: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  track: {
    width: '100%',
    maxWidth: 320,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.2)',
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: colors.emerald,
  },
  meta: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
  },
  error: {
    color: '#fca5a5',
    textAlign: 'center',
    fontSize: 14,
  },
});
