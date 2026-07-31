import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import type { OttVideo } from '@/src/lib/ott';

type Props = {
  videos: OttVideo[];
  loading?: boolean;
  subtitle?: string;
  onBrowseAll?: () => void;
  openCtaLabel?: string;
};

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function OttPreviewCard({ video, onPress }: { video: OttVideo; onPress: () => void }) {
  const { colors: c } = useAppAppearance();
  return (
    <Pressable style={styles.previewCard} onPress={onPress}>
      <View style={[styles.previewThumb, { backgroundColor: c.surfaceElevated }]}>
        {video.thumbnailUrl ? (
          <Image
            source={{ uri: video.thumbnailUrl }}
            style={styles.previewImage}
            contentFit="cover"
            cachePolicy="memory-disk"
          />
        ) : (
          <LinearGradient
            colors={['#1A3557', '#254A73']}
            style={styles.previewPlaceholder}
          >
            <Ionicons name="play-circle" size={32} color="rgba(255,255,255,0.85)" />
          </LinearGradient>
        )}
        {video.durationSeconds ? (
          <View style={styles.durationBadge}>
            <Text style={styles.durationText}>{formatDuration(video.durationSeconds)}</Text>
          </View>
        ) : null}
        <View style={styles.offlineBadge}>
          <Ionicons name="download-outline" size={10} color="#fff" />
          <Text style={styles.offlineBadgeText}>Offline</Text>
        </View>
      </View>
      <Text style={[styles.previewTitle, { color: c.text }]} numberOfLines={2}>
        {video.title}
      </Text>
      {video.subjectName ? (
        <Text style={[styles.previewMeta, { color: c.textMuted }]} numberOfLines={1}>
          {video.subjectName}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function StudentDashboardOttSection({
  videos,
  loading,
  subtitle = 'Download lessons to watch offline on this device',
  onBrowseAll,
  openCtaLabel,
}: Props) {
  const { colors: c } = useAppAppearance();
  const router = useRouter();
  const featured = videos[0] ?? null;
  const previews = useMemo(() => videos.slice(0, 8), [videos]);

  const openOtt = onBrowseAll ?? (() => router.push('/student/ott'));
  const ctaLabel =
    openCtaLabel ??
    (loading ? 'Loading videos…' : videos.length ? 'Open Viswam OTT' : 'Explore Viswam OTT');

  return (
    <View style={styles.wrap}>
      <View style={styles.sectionHeader}>
        <View style={styles.sectionTitleRow}>
          <View style={[styles.brandDot, { backgroundColor: c.accent }]} />
          <Text style={[styles.sectionTitle, { color: c.text }]}>Viswam OTT</Text>
        </View>
        <Pressable style={styles.seeAllBtn} onPress={openOtt} hitSlop={8}>
          <Text style={[styles.seeAllText, { color: c.accent }]}>Browse all</Text>
          <Ionicons name="chevron-forward" size={14} color={c.accent} />
        </Pressable>
      </View>
      <Text style={[styles.sectionSub, { color: c.textMuted }]}>{subtitle}</Text>

      <Pressable onPress={openOtt}>
        <LinearGradient
          colors={['#0B1F3A', '#153456', '#1e4a7a']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.heroCard}
        >
          <View style={styles.heroBadge}>
            <Ionicons name="film-outline" size={12} color={c.accent} />
            <Text style={styles.heroBadgeText}>Mobile learning library</Text>
          </View>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {featured ? featured.title : 'Your class videos are here'}
          </Text>
          <Text style={styles.heroSub} numberOfLines={2}>
            {featured?.subjectName
              ? `${featured.subjectName}${featured.classLabel ? ` · ${featured.classLabel}` : ''}`
              : 'Stream-free - save videos to your phone and watch anytime'}
          </Text>
          <View style={styles.heroCta}>
            <Ionicons name="download-outline" size={16} color={c.primary} />
            <Text style={[styles.heroCtaText, { color: c.primary }]}>{ctaLabel}</Text>
          </View>
          <Ionicons
            name="play-circle"
            size={56}
            color="rgba(255,255,255,0.12)"
            style={styles.heroDecorIcon}
          />
        </LinearGradient>
      </Pressable>

      {previews.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.previewScroll}
        >
          {previews.map((video) => (
            <OttPreviewCard key={video.id} video={video} onPress={openOtt} />
          ))}
        </ScrollView>
      ) : !loading ? (
        <View style={[styles.emptyCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Ionicons name="cloud-download-outline" size={28} color={c.textMuted} />
          <Text style={[styles.emptyTitle, { color: c.text }]}>No OTT videos yet</Text>
          <Text style={[styles.emptySub, { color: c.textMuted }]}>
            Your school will add lessons here when they are ready
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const PREVIEW_WIDTH = 148;

const styles = StyleSheet.create({
  wrap: {
    marginTop: spacing.xl,
    paddingTop: spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    marginBottom: 6,
    gap: spacing.sm,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  brandDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    flexShrink: 1,
  },
  seeAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, flexShrink: 0 },
  seeAllText: { fontSize: 13, fontWeight: '700' },
  sectionSub: {
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
    fontSize: 13,
  },

  heroCard: {
    marginHorizontal: spacing.md,
    borderRadius: radius.xl,
    padding: spacing.lg,
    overflow: 'hidden',
    minHeight: 148,
    position: 'relative',
  },
  heroDecorIcon: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    pointerEvents: 'none',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(0,168,107,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(0,168,107,0.35)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.pill,
    marginBottom: spacing.sm,
  },
  heroBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: 'rgba(167,243,208,0.95)',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  heroTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#fff',
    lineHeight: 24,
    paddingRight: 48,
  },
  heroSub: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255,255,255,0.75)',
    paddingRight: 48,
  },
  heroCta: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: '#fff',
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.lg,
    zIndex: 1,
  },
  heroCtaText: { fontWeight: '700', fontSize: 13 },

  previewScroll: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  previewCard: {
    width: PREVIEW_WIDTH,
    marginRight: spacing.sm,
  },
  previewThumb: {
    width: PREVIEW_WIDTH,
    height: PREVIEW_WIDTH * 0.56,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  previewImage: { width: '100%', height: '100%' },
  previewPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(0,0,0,0.72)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  durationText: { color: '#fff', fontSize: 10, fontWeight: '600' },
  offlineBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(11,31,58,0.85)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  offlineBadgeText: { color: '#fff', fontSize: 9, fontWeight: '700' },
  previewTitle: {
    marginTop: 8,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 17,
  },
  previewMeta: { marginTop: 2, fontSize: 11 },

  emptyCard: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    padding: spacing.lg,
    alignItems: 'center',
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.xs,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700' },
  emptySub: { fontSize: 13, textAlign: 'center' },
});
