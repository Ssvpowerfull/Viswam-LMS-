import { memo, useCallback } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ListRenderItem,
} from 'react-native';
import { Image } from 'expo-image';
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

const CARD_WIDTH = 168;
const CARD_GAP = 12;
const CARD_STRIDE = CARD_WIDTH + CARD_GAP;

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

type RowCardProps = {
  video: OttCatalogItem;
  progress: number;
  onPressVideo: (contentId: string, productCode?: string) => void;
};

const PathsVideoCard = memo(function PathsVideoCard({
  video,
  progress,
  onPressVideo,
}: RowCardProps) {
  const thumb = video.thumbnailUrl ? resolveMediaUrl(video.thumbnailUrl) : null;

  return (
    <Pressable
      style={styles.videoCard}
      onPress={() => onPressVideo(video._id, video.productCode)}
    >
      <View style={styles.videoThumb}>
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={styles.videoImage}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={video._id}
          />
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
});

export function PathsVideoRow({
  title,
  subtitle,
  videos,
  loading,
  progressById,
  onPressHeader,
  onPressVideo,
}: Props) {
  const renderItem: ListRenderItem<OttCatalogItem> = useCallback(
    ({ item }) => (
      <PathsVideoCard
        video={item}
        progress={progressById?.[item._id] ?? 0}
        onPressVideo={onPressVideo}
      />
    ),
    [onPressVideo, progressById],
  );

  const keyExtractor = useCallback((item: OttCatalogItem) => item._id, []);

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
      <FlatList
        horizontal
        data={videos}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.rowScroll}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={5}
        removeClippedSubviews
        getItemLayout={(_, index) => ({
          length: CARD_STRIDE,
          offset: CARD_STRIDE * index,
          index,
        })}
      />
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
  rowScroll: { paddingHorizontal: 16 },
  loader: { marginLeft: 16, marginBottom: 8 },
  videoCard: { width: CARD_WIDTH, marginRight: CARD_GAP },
  videoThumb: {
    width: CARD_WIDTH,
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
