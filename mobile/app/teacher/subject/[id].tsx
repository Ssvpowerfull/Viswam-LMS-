import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { InlineContentPreview } from '@/src/components/InlineContentPreview';
import { LoadingView } from '@/src/components/LoadingView';
import { fetchTeacherLearningPaths } from '@/src/lib/teacher-api';
import {
  contentPlaybackUrl,
  getYouTubeEmbedUrl,
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  normalizeLearningPathItem,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import { getPreviewModeForItem } from '@/src/lib/content-preview';
import { getPdfOpenUrl, resolveMediaUrl, resolvePdfPreviewUrl } from '@/src/lib/media-url';
import { colors, radius, spacing } from '@/src/theme';

type PreviewState = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video';
  url: string;
  openExternalUrl?: string;
} | null;

function toItem(row: {
  _id: string;
  title?: string;
  contentType?: string;
  type?: string;
  fileUrl?: string;
  contentChannel?: string;
}): LearningPathItem {
  return normalizeLearningPathItem({
    _id: row._id,
    title: row.title,
    type: row.type,
    contentType: row.contentType,
    fileUrl: row.fileUrl,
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
      contentChannel?: string;
    }>
  >([]);
  const [preview, setPreview] = useState<PreviewState>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const rows = await fetchTeacherLearningPaths(String(id));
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

  const openItem = (row: (typeof items)[0]) => {
    const item = toItem(row);
    if (isOttVideoContent(item)) {
      router.push('/teacher/ott');
      return;
    }
    const url = contentPlaybackUrl(item);
    if (!url) return;
    if (isDocumentContent(item)) {
      void (async () => {
        const resolved = await resolvePdfPreviewUrl(url, row.title || 'preview.pdf');
        setPreview({
          title: row.title || 'Textbook',
          mode: 'pdf',
          url: resolved,
          openExternalUrl: getPdfOpenUrl(url),
        });
      })();
      return;
    }
    const mode = getPreviewModeForItem(item);
    const embed = getYouTubeEmbedUrl(url);
    setPreview({
      title: row.title || 'Video',
      mode: mode === 'pdf' ? 'pdf' : embed ? 'youtube' : 'video',
      url: embed || resolveMediaUrl(url),
      openExternalUrl: url.startsWith('http') ? url : resolveMediaUrl(url),
    });
  };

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
              Textbooks open here. OTT videos are in the Viswam OTT tab.
            </Text>
          ) : null
        }
        ListEmptyComponent={<Text style={styles.empty}>No materials for this subject yet.</Text>}
        renderItem={({ item }) => {
          const learningItem = toItem(item);
          const isDoc = isDocumentContent(learningItem);
          const isOtt = isOttVideoContent(learningItem);
          return (
            <Pressable style={styles.card} onPress={() => openItem(item)}>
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
                  {isOtt ? 'Viswam OTT · open OTT tab' : isDoc ? 'Textbook' : 'Video'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          );
        }}
      />

      <InlineContentPreview
        title={preview?.title || ''}
        mode={preview?.mode ?? null}
        url={preview?.url ?? null}
        openExternalUrl={preview?.openExternalUrl}
        onClose={() => setPreview(null)}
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
