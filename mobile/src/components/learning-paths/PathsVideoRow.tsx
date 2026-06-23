import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { OttCatalogItem } from '@/src/lib/ott-api';
import { resolveMediaUrl } from '@/src/lib/media-url';
import {
  STREAMING_BORDER,
  STREAMING_GOLD,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

function formatDuration(seconds?: number): string {
  if (!seconds || seconds <= 0) return '';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

type Props = {
  title: string;
  subtitle?: string;
  videos: OttCatalogItem[];
  loading?: boolean;
  progressById?: Record<string, number>;
  onPressHeader?: () => void;
  onPressVideo: (contentId: string, productCode?: string) => void;
};

export function PathsVideoRow({
  title,
  subtitle,
  videos,
  loading,
  progressById,
  onPressHeader,
  onPressVideo,
}: Props) {
  if (loading) {
    return (
      <View style={styles.section}>
        <Text style={styles.rowTitle}>{title}</Text>
        <ActivityIndicator color={STREAMING_GOLD} style={styles.loader} />
      </View>
    );
  }

  if (!videos.length) return null;

  const header = (
    <View style={styles.rowHeaderText}>
      <Text style={styles.rowTitle}>{title}</Text>
      {subtitle ? <Text style={styles.rowSubtitle}>{subtitle}</Text> : null}
    </View>
  );

  return (
    <View style={styles.section}>
      {onPressHeader ? (
        <Pressable style={styles.rowHeader} onPress={onPressHeader}>
          {header}
          <Ionicons name="chevron-forward" size={18} color={STREAMING_TEXT_MUTED} />
        </Pressable>
      ) : (
        <View style={styles.rowHeaderStatic}>{header}</View>
      )}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rowScroll}>
        {videos.map((video) => {
          const thumb = video.thumbnailUrl ? resolveMediaUrl(video.thumbnailUrl) : null;
          const progress = progressById?.[video._id] ?? 0;
          return (
            <Pressable
              key={video._id}
              style={styles.videoCard}
              onPress={() => onPressVideo(video._id, video.productCode)}
            >
              <View style={styles.videoThumb}>
                {thumb ? (
                  <Image source={{ uri: thumb }} style={styles.videoImage} />
                ) : (
                  <LinearGradient colors={['#1A3557', '#254A73']} style={styles.videoPlaceholder}>
                    <Ionicons name="play-circle" size={32} color="rgba(255,255,255,0.85)" />
                  </LinearGradient>
                )}
                <View style={styles.videoPlayBadge}>
                  <Ionicons name="play" size={12} color="#fff" />
                </View>
                {video.duration ? (
                  <View style={styles.videoDuration}>
                    <Text style={styles.videoDurationText}>{formatDuration(video.duration)}</Text>
                  </View>
                ) : null}
                {progress > 0 && progress < 92 ? (
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${Math.min(100, progress)}%` }]} />
                  </View>
                ) : null}
              </View>
              <Text style={styles.videoTitle} numberOfLines={2}>
                {video.title || 'Untitled lesson'}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 20 },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  rowHeaderStatic: {
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  rowHeaderText: { flex: 1, gap: 2 },
  rowTitle: { color: '#fff', fontSize: 17, fontWeight: '800' },
  rowSubtitle: { color: STREAMING_TEXT_MUTED, fontSize: 12, marginTop: 2 },
  rowScroll: { paddingHorizontal: 16, gap: 12 },
  loader: { marginLeft: 16, marginBottom: 8 },
  videoCard: { width: 168 },
  videoThumb: {
    width: 168,
    height: 94,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  videoImage: { width: '100%', height: '100%' },
  videoPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoPlayBadge: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoDuration: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.72)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  videoDurationText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  progressTrack: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: STREAMING_GOLD,
  },
  videoTitle: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
    marginTop: 6,
    lineHeight: 16,
  },
});
