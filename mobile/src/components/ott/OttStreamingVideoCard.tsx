import { TvFocusablePressable as Pressable } from '@/src/components/tv/TvFocusablePressable';
import { memo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { resolveMediaUrl } from '@/src/lib/media-url';
import { formatBytes } from '@/src/lib/ott-offline';
import type { OttCatalogItem } from '@/src/lib/ott-api';
import { isOttStreamLimitReached } from '@/src/lib/ott-api';
import {
  STREAMING_BORDER,
  STREAMING_GOLD,
  STREAMING_SURFACE,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

type Props = {
  item: OttCatalogItem;
  saved: boolean;
  isNew: boolean;
  isDownloading: boolean;
  downloadPercent?: number;
  streamingId?: string | null;
  showStream: boolean;
  showDownload: boolean;
  quotaFull?: boolean;
  onPlayPrimary: () => void;
  onStream: () => void;
  onDownload: () => void;
  onPlayOffline: () => void;
  onDeleteOffline: () => void;
};

export const OttStreamingVideoCard = memo(function OttStreamingVideoCard({
  item,
  saved,
  isNew,
  isDownloading,
  downloadPercent,
  streamingId,
  showStream,
  showDownload,
  quotaFull,
  onPlayPrimary,
  onStream,
  onDownload,
  onPlayOffline,
  onDeleteOffline,
}: Props) {
  const id = String(item._id);
  const thumb = item.thumbnailUrl ? resolveMediaUrl(item.thumbnailUrl) : null;
  const busy = streamingId === id || isDownloading;
  const limitReached = isOttStreamLimitReached(item);
  const viewsLabel =
    item.maxViews != null
      ? `${Number(item.viewsUsed) || 0} / ${item.maxViews} views${limitReached ? ' · Limit reached' : ''}`
      : null;

  return (
    <View style={styles.card}>
      <Pressable style={styles.thumbWrap} onPress={onPlayPrimary}>
        {thumb ? (
          <Image
            source={{ uri: thumb }}
            style={styles.thumbImage}
            contentFit="cover"
            cachePolicy="memory-disk"
            recyclingKey={id}
          />
        ) : (
          <LinearGradient colors={['#1A3557', '#254A73', '#0B1F3A']} style={styles.thumbFallback} />
        )}
        <LinearGradient colors={['transparent', 'rgba(0,0,0,0.85)']} style={styles.thumbScrim} />
        <View style={styles.playBadge}>
          <Ionicons name="play" size={18} color="#fff" />
        </View>
        {isNew ? (
          <View style={styles.newBadge}>
            <Text style={styles.newBadgeText}>NEW</Text>
          </View>
        ) : null}
        {saved ? (
          <View style={styles.savedBadge}>
            <Ionicons name="download" size={10} color="#fff" />
            <Text style={styles.savedBadgeText}>Saved</Text>
          </View>
        ) : limitReached ? (
          <View style={styles.limitBadge}>
            <Text style={styles.limitBadgeText}>Limit reached</Text>
          </View>
        ) : null}
        <View style={styles.thumbText}>
          {item.chapter?.trim() ? (
            <Text style={styles.chapter} numberOfLines={1}>
              {item.chapter.trim()}
            </Text>
          ) : null}
          <Text style={styles.title} numberOfLines={2}>
            {item.title || 'Untitled'}
          </Text>
          <Text style={styles.meta} numberOfLines={1}>
            {[item.subjectName, item.productCode, item.classNumber ? `Class ${item.classNumber}` : null]
              .filter(Boolean)
              .join(' · ')}
            {item.size ? ` · ${formatBytes(item.size)}` : ''}
            {viewsLabel ? ` · ${viewsLabel}` : ''}
          </Text>
        </View>
      </Pressable>

      <View style={styles.actions}>
        {showStream && !saved ? (
          <Pressable
            style={[styles.actionBtn, styles.watchBtn, (busy || limitReached) && styles.actionDisabled]}
            disabled={busy || limitReached}
            onPress={limitReached ? undefined : onStream}
          >
            {streamingId === id ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <>
                <Ionicons name={limitReached ? 'lock-closed' : 'play-circle'} size={16} color="#fff" />
                <Text style={styles.actionText}>{limitReached ? 'Limit reached' : 'Watch'}</Text>
              </>
            )}
          </Pressable>
        ) : null}
        {showDownload ? (
          saved && !isDownloading ? (
            <>
              <Pressable style={[styles.actionBtn, styles.offlineBtn]} onPress={onPlayOffline}>
                <Ionicons name="phone-portrait-outline" size={16} color="#fff" />
                <Text style={styles.actionText}>Offline</Text>
              </Pressable>
              <Pressable style={styles.iconBtn} onPress={onDeleteOffline}>
                <Ionicons name="trash-outline" size={18} color="#fca5a5" />
              </Pressable>
            </>
          ) : (
            <Pressable
              style={[styles.actionBtn, styles.downloadBtn, (busy || quotaFull) && styles.actionDisabled]}
              disabled={busy || quotaFull}
              onPress={onDownload}
            >
              {isDownloading ? (
                <Text style={styles.actionText}>Downloading {downloadPercent ?? 0}%</Text>
              ) : (
                <>
                  <Ionicons name="download-outline" size={16} color="#fff" />
                  <Text style={styles.actionText}>{quotaFull ? 'Quota full' : 'Download'}</Text>
                </>
              )}
            </Pressable>
          )
        ) : null}
      </View>
      {isDownloading ? (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${downloadPercent ?? 0}%` }]} />
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  card: {
    marginBottom: 16,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: STREAMING_BORDER,
  },
  thumbWrap: {
    height: 168,
    backgroundColor: '#000',
  },
  thumbImage: { width: '100%', height: '100%' },
  thumbFallback: { flex: 1 },
  thumbScrim: {
    ...StyleSheet.absoluteFillObject,
  },
  playBadge: {
    position: 'absolute',
    top: '42%',
    left: '50%',
    marginLeft: -22,
    marginTop: -22,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  newBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: STREAMING_GOLD,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  newBadgeText: { fontSize: 9, fontWeight: '800', color: '#0B1F3A' },
  savedBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  savedBadgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  limitBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(185, 28, 28, 0.92)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  limitBadgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  thumbText: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
  },
  chapter: {
    color: STREAMING_GOLD,
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 2,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  title: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 20,
  },
  meta: {
    marginTop: 4,
    color: STREAMING_TEXT_MUTED,
    fontSize: 11,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
  },
  watchBtn: { backgroundColor: '#0d9488' },
  downloadBtn: { backgroundColor: '#1A3557' },
  offlineBtn: { backgroundColor: '#1A3557' },
  actionDisabled: { opacity: 0.55 },
  actionText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(239,68,68,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.35)',
  },
  progressTrack: {
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  progressFill: {
    height: '100%',
    backgroundColor: STREAMING_GOLD,
  },
});
