import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, Linking } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Video, ResizeMode, AVPlaybackStatus } from 'expo-av';
import { LoadingView } from '@/src/components/LoadingView';
import { fetchOttCatalog, postWatchProgress, type OttVideo } from '@/src/lib/ott';
import { colors, spacing } from '@/src/theme';

export default function WatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const videoRef = useRef<Video>(null);
  const [item, setItem] = useState<OttVideo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchOttCatalog().then((cat) => {
      const found = cat.videos.find((v) => v.id === id);
      setItem(found || null);
      setLoading(false);
    });
  }, [id]);

  const onStatus = (status: AVPlaybackStatus) => {
    if (!status.isLoaded || !item) return;
    const pos = (status.positionMillis || 0) / 1000;
    const dur = (status.durationMillis || 0) / 1000;
    if (dur > 0 && pos > 0 && Math.floor(pos) % 10 === 0) {
      void postWatchProgress({
        contentId: item.id,
        positionSeconds: pos,
        durationSeconds: dur,
        title: item.title,
      });
    }
  };

  if (loading) return <LoadingView label="Opening player…" />;
  if (!item) {
    return (
      <View style={styles.center}>
        <Text style={styles.err}>Video not found</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  if (item.isYouTubeVideo && item.youtubeUrl) {
    return (
      <View style={styles.root}>
        <Pressable style={styles.topBack} onPress={() => router.back()}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>{item.title}</Text>
        <Pressable
          style={styles.ytBtn}
          onPress={() => Linking.openURL(item.youtubeUrl!)}
        >
          <Text style={styles.ytBtnText}>Open in YouTube</Text>
        </Pressable>
      </View>
    );
  }

  if (!item.videoUrl) {
    return (
      <View style={styles.center}>
        <Text style={styles.err}>No playable URL</Text>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Pressable style={styles.topBack} onPress={() => router.back()}>
        <Text style={styles.back}>← Back</Text>
      </Pressable>
      <Video
        ref={videoRef}
        style={styles.player}
        source={{ uri: item.videoUrl }}
        useNativeControls
        resizeMode={ResizeMode.CONTAIN}
        onPlaybackStatusUpdate={onStatus}
      />
      <View style={styles.meta}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.sub}>
          {[item.classLabel, item.subjectName].filter(Boolean).join(' · ')}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg },
  player: { width: '100%', aspectRatio: 16 / 9, backgroundColor: '#000' },
  topBack: { padding: spacing.md, paddingTop: 48 },
  back: { color: colors.emerald, fontSize: 16, fontWeight: '600' },
  meta: { padding: spacing.md },
  title: { color: colors.text, fontSize: 18, fontWeight: '700' },
  sub: { color: colors.textMuted, marginTop: 4 },
  err: { color: colors.text, fontSize: 16 },
  ytBtn: {
    margin: spacing.md,
    backgroundColor: colors.emerald,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  ytBtnText: { color: colors.white, fontWeight: '700' },
});
