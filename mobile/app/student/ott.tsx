import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { ContentRow } from '@/src/components/ContentRow';
import { LoadingView } from '@/src/components/LoadingView';
import {
  fetchContinueWatchingIds,
  fetchOttCatalog,
  groupBySubject,
  type OttVideo,
} from '@/src/lib/ott';
import { colors, radius, spacing } from '@/src/theme';

export default function StudentOtt() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [videos, setVideos] = useState<OttVideo[]>([]);
  const [message, setMessage] = useState<string | undefined>();
  const [continueIds, setContinueIds] = useState<string[]>([]);

  useEffect(() => {
    Promise.all([fetchOttCatalog(), fetchContinueWatchingIds()]).then(([cat, ids]) => {
      setVideos(cat.videos);
      setMessage(cat.message);
      setContinueIds(ids);
      setLoading(false);
    });
  }, []);

  const continueWatching = useMemo(
    () => videos.filter((v) => continueIds.includes(v.id)),
    [videos, continueIds],
  );
  const featured = videos[0];
  const subjectRows = useMemo(() => groupBySubject(videos), [videos]);

  const openVideo = (v: OttVideo) => router.push(`/student/watch/${v.id}`);

  if (loading) return <LoadingView label="Loading Viswam OTT…" />;

  return (
    <ScrollView style={[styles.root, { backgroundColor: '#f0fdf4' }]}>
      <PremiumHeader
        title="Viswam OTT"
        subtitle="Premium streaming for your class"
        badge="Streaming"
      />

      {message && !videos.length ? (
        <Text style={styles.message}>{message}</Text>
      ) : null}

      {featured ? (
        <Pressable onPress={() => openVideo(featured)} style={styles.heroWrap}>
          <LinearGradient
            colors={[colors.emerald, colors.emeraldDark, colors.bgGradientTop]}
            style={styles.hero}
          >
            <Text style={styles.heroBadge}>Featured</Text>
            <Text style={styles.heroTitle} numberOfLines={2}>
              {featured.title}
            </Text>
            <Text style={styles.heroMeta}>
              {[featured.classLabel, featured.subjectName].filter(Boolean).join(' · ')}
            </Text>
            <View style={styles.playBtn}>
              <Text style={styles.playBtnText}>▶ Play</Text>
            </View>
          </LinearGradient>
        </Pressable>
      ) : null}

      <ContentRow title="Continue watching" videos={continueWatching} onVideoPress={openVideo} />
      {subjectRows.map((row) => (
        <ContentRow
          key={row.title}
          title={row.title}
          videos={row.videos}
          onVideoPress={openVideo}
        />
      ))}
      {!videos.length ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No videos yet</Text>
          <Text style={styles.emptySub}>
            Videos appear when your school assigns content for your class.
          </Text>
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  message: { color: colors.gold, padding: spacing.md, fontSize: 13 },
  heroWrap: { paddingHorizontal: spacing.md, marginBottom: spacing.md },
  hero: {
    borderRadius: radius.xl,
    padding: spacing.lg,
    minHeight: 180,
    justifyContent: 'flex-end',
  },
  heroBadge: {
    color: colors.gold,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  heroTitle: { color: colors.text, fontSize: 22, fontWeight: '800', marginTop: 8 },
  heroMeta: { color: colors.textMuted, fontSize: 13, marginTop: 4 },
  playBtn: {
    alignSelf: 'flex-start',
    marginTop: spacing.md,
    backgroundColor: colors.emerald,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: radius.pill,
  },
  playBtnText: { color: colors.white, fontWeight: '700' },
  empty: { padding: spacing.xl, alignItems: 'center' },
  emptyTitle: { color: colors.text, fontSize: 18, fontWeight: '700' },
  emptySub: { color: colors.textMuted, textAlign: 'center', marginTop: 8, lineHeight: 20 },
});
