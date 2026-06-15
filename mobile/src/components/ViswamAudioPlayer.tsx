import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Audio } from 'expo-av';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '@/src/theme';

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

/** Portrait-friendly audio playback — does not lock landscape. */
export function ViswamAudioPlayer({ uri, title, style }: Props) {
  const soundRef = useRef<Audio.Sound | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [durationMs, setDurationMs] = useState(0);
  const [positionMs, setPositionMs] = useState(0);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        await Audio.setAudioModeAsync({ playsInSilentModeIOS: true });
        const { sound } = await Audio.Sound.createAsync(
          { uri },
          { shouldPlay: false },
          (status) => {
            if (!status.isLoaded || !mounted) return;
            setPlaying(status.isPlaying);
            setDurationMs(status.durationMillis || 0);
            setPositionMs(status.positionMillis || 0);
            if (status.didJustFinish) setPlaying(false);
          },
        );
        soundRef.current = sound;
      } catch (e) {
        if (mounted) {
          setError(e instanceof Error ? e.message : 'Could not load audio');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
      void soundRef.current?.unloadAsync();
      soundRef.current = null;
    };
  }, [uri]);

  const togglePlay = async () => {
    const sound = soundRef.current;
    if (!sound) return;
    const status = await sound.getStatusAsync();
    if (!status.isLoaded) return;
    if (status.isPlaying) {
      await sound.pauseAsync();
      return;
    }
    if (status.positionMillis >= (status.durationMillis || 0) - 250) {
      await sound.setPositionAsync(0);
    }
    await sound.playAsync();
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
        <Text style={styles.error}>{error}</Text>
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
