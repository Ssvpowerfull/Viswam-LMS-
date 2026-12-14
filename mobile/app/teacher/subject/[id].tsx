import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import { LoadingView } from '@/src/components/LoadingView';
import { useLearningPathPreview } from '@/src/hooks/useLearningPathPreview';
import { fetchTeacherLearningPaths } from '@/src/lib/teacher-api';
import {
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  isVideoContent,
  normalizeLearningPathItem,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import { colors, radius, spacing } from '@/src/theme';

function toItem(row: {
  _id: string;
  title?: string;
  contentType?: string;
  type?: string;
  fileUrl?: string;
  fileUrls?: string[];
  youtubeUrl?: string;
  contentChannel?: string;
}): LearningPathItem {
  return normalizeLearningPathItem({
    _id: row._id,
    title: row.title,
    type: row.type,
    contentType: row.contentType,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    youtubeUrl: row.youtubeUrl,
    contentChannel: row.contentChannel,
  });
}

export default function TeacherSubjectScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('Subject');
  const [items, setItems] = useState<
    Array<{
      _id: string;
      title?: string;
      contentType?: string;
      type?: string;
      fileUrl?: string;
      fileUrls?: string[];
      youtubeUrl?: string;
      contentChannel?: string;
    }>
  >([]);
  const { preview, previewLoading, landscapePending, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience: 'teacher',
  });

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    let rows: Awaited<ReturnType<typeof fetchTeacherLearningPaths>>;
    try {
      rows = await fetchTeacherLearningPaths(String(id), { strict: true });
    } catch (err) {
      // a failed read must not show as "No materials for this subject yet" (HUI-061)
      setItems([]);
      setLoadError(loadErrorMessage(err, 'learning materials'));
      setLoading(false);
      return;
    }
    const match = rows.find((r) => String(r._id) === String(id));
    if (match) {
      setTitle(match.name || 'Subject');
      setItems(match.vishwamEduContent || []);
    } else if (rows.length === 1) {
      setTitle(rows[0].name || 'Subject');
      setItems(rows[0].vishwamEduContent || []);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const sections = useMemo(() => {
    const docs = items.filter((r) => isDocumentContent(toItem(r)));
    const videos = items.filter(
      (r) => isLearningPathVideoContent(toItem(r)) || isOttVideoContent(toItem(r)),
    );
    return { docs, videos };
  }, [items]);

  if (loading) return <LoadingView label="Loading subject…" />;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.back}>
          <Ionicons name="arrow-back" size={22} color={colors.navy} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.subtitle}>Learning materials</Text>
        </View>
      </View>

      <FlatList
        data={[...sections.docs, ...sections.videos]}
        keyExtractor={(item) => item._id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          items.length ? (
            <Text style={styles.sectionHint}>
              Tap a textbook for PDF preview. OTT videos are in the Viswam OTT tab.
            </Text>
          ) : null
        }
        ListEmptyComponent={
          loadError ? (
            <LoadErrorView message={loadError} onRetry={() => void load()} />
          ) : (
            <Text style={styles.empty}>No materials for this subject yet.</Text>
          )
        }
        renderItem={({ item }) => {
          const learningItem = toItem(item);
          const isDoc = isDocumentContent(learningItem);
          const isOtt = isOttVideoContent(learningItem);
          const isVideo =
            !isDoc &&
            (isLearningPathVideoContent(learningItem) ||
              isOttVideoContent(learningItem) ||
              isVideoContent(learningItem));
          return (
            <Pressable
              style={styles.card}
              onPress={() => openLearningPathItem(toItem(item))}
            >
              <View style={styles.iconWrap}>
                <Ionicons
                  name={isDoc ? 'document-text-outline' : isOtt ? 'tv-outline' : 'play-circle-outline'}
                  size={20}
                  color={colors.emerald}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{item.title || 'Untitled'}</Text>
                <Text style={styles.cardMeta}>
                  {isOtt
                    ? 'Uploaded video · tap to preview'
                    : isDoc
                      ? 'Textbook · tap to preview'
                      : isVideo
                        ? 'Video · tap to play'
                        : 'Content · tap to open'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          );
        }}
      />

      <LearningPathPreviewModal
        preview={preview}
        loading={previewLoading}
        landscapePending={landscapePending}
        onClose={closePreview}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.white,
  },
  back: { padding: 4 },
  title: { fontSize: 17, fontWeight: '700', color: colors.navy },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  list: { padding: spacing.lg, paddingBottom: 48 },
  sectionHint: { fontSize: 13, color: colors.textMuted, marginBottom: spacing.md },
  empty: { textAlign: 'center', color: colors.textMuted, marginTop: 24 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    marginBottom: spacing.sm,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: 'rgba(0,168,107,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 14, fontWeight: '600', color: colors.navy },
  cardMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
