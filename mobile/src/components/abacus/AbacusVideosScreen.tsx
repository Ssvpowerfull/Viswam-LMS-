import { useCallback, useEffect, useMemo, useState } from 'react';
import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { BackHandler, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import { LoadingView } from '@/src/components/LoadingView';
import { useLearningPathPreview } from '@/src/hooks/useLearningPathPreview';
import type { AdminLearningPathRow } from '@/src/lib/admin-api';
import { fetchAbacusCatalog, sanitizeAbacusCatalog } from '@/src/lib/abacus/admin';
import type { AbacusCategory } from '@/src/lib/abacus/types';
import { abacusLearnerFolders } from '@/src/lib/abacus-video-groups';
import { lmsAbacusHubPath } from '@/src/lib/abacus-navigation';
import { fetchAdminLearningPaths } from '@/src/lib/admin-api';
import {
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  learningPathContentDisplayKind,
  learningPathContentTypeLabel,
  normalizeLearningPathItem,
} from '@/src/lib/learning-path-content';
import { flattenTeacherLearningPathRows } from '@/src/lib/learning-paths-catalog';
import { isAbacusLearningPathRow } from '@/src/lib/school-abacus';
import { fetchStudentLearningPathRows } from '@/src/lib/student';
import { fetchTeacherLearningPaths } from '@/src/lib/teacher-api';
import { radius, spacing } from '@/src/theme';
import { STREAMING_GOLD, STREAMING_SURFACE, STREAMING_TEXT_MUTED } from '@/src/theme/streaming';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

type Role = 'student' | 'teacher' | 'admin';

type BrowseCard = {
  key: string;
  label: string;
  subtitle: string;
};

function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

function toLearningItem(row: AdminLearningPathRow) {
  return normalizeLearningPathItem({
    _id: row._id,
    title: row.title,
    type: row.type,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    contentChannel: row.contentChannel,
  });
}

function AbacusPathsBrowse({ role }: { role: Role }) {
  const router = useRouter();
  const { colors: c } = useAppAppearance();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<AdminLearningPathRow[]>([]);
  const [catalog, setCatalog] = useState<AbacusCategory[]>([]);
  const [categoryKey, setCategoryKey] = useState<string | null>(null);
  const [levelKey, setLevelKey] = useState<string | null>(null);

  const { preview, previewLoading, landscapePending, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience: role === 'admin' ? 'admin' : role,
  });

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    const [pathRes, catalogRes] = await Promise.allSettled([
      role === 'student'
        ? fetchStudentLearningPathRows().then((r) => r.rows as AdminLearningPathRow[])
        : role === 'admin'
          ? fetchAdminLearningPaths()
          : fetchTeacherLearningPaths(undefined, { refresh: true }).then(flattenTeacherLearningPathRows),
      fetchAbacusCatalog().then((items) => sanitizeAbacusCatalog(items)),
    ]);
    setRows(pathRes.status === 'fulfilled' ? pathRes.value.filter((row) => isAbacusLearningPathRow(row)) : []);
    setCatalog(catalogRes.status === 'fulfilled' ? catalogRes.value : []);
    const failed = pathRes.status === 'rejected' ? pathRes : catalogRes.status === 'rejected' ? catalogRes : null;
    setLoadError(failed ? loadErrorMessage(failed.reason, 'Abacus videos') : '');
    setLoading(false);
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => abacusLearnerFolders(rows, catalog), [rows, catalog]);
  const selectedCategory = groups.find((group) => group.key === categoryKey) ?? null;
  const selectedLevel = selectedCategory?.levels.find((level) => level.key === levelKey) ?? null;

  const goBackToHub = useCallback(() => {
    router.push(lmsAbacusHubPath(role));
  }, [router, role]);

  const goBack = useCallback(() => {
    if (levelKey) {
      setLevelKey(null);
      return;
    }
    if (categoryKey) {
      setCategoryKey(null);
      return;
    }
    goBackToHub();
  }, [categoryKey, levelKey, goBackToHub]);

  useFocusEffect(
    useCallback(() => {
      const onBack = () => {
        if (levelKey) {
          setLevelKey(null);
          return true;
        }
        if (categoryKey) {
          setCategoryKey(null);
          return true;
        }
        return false;
      };
      const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
      return () => sub.remove();
    }, [categoryKey, levelKey]),
  );

  const renderContentCard = (row: AdminLearningPathRow, index: number) => {
    const item = toLearningItem(row);
    const kind = learningPathContentDisplayKind(item);
    const typeLabel = learningPathContentTypeLabel(item);
    const isVideo = kind === 'ott' || kind === 'video' || isOttVideoContent(item) || isLearningPathVideoContent(item);
    const icon = isVideo ? 'play' : isDocumentContent(item) ? 'document-text' : 'layers';

    return (
      <Pressable
        key={String(row._id)}
        style={styles.lessonCard}
        onPress={() => openLearningPathItem(item)}
      >
        <LinearGradient
          colors={['#102743', '#1C4A76', '#0B1F3A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.lessonArtwork}
        >
          <View style={styles.lessonPlay}>
            <Ionicons name={icon} size={22} color="#132A45" />
          </View>
          <Text style={styles.lessonArtworkNumber}>{String(index + 1).padStart(2, '0')}</Text>
        </LinearGradient>
        <View style={styles.lessonBody}>
          <Text style={styles.lessonEyebrow}>
            {isVideo ? 'VIDEO LESSON' : typeLabel.toUpperCase()}
            {`  ·  ${String(index + 1).padStart(2, '0')}`}
          </Text>
          <Text style={styles.lessonTitle} numberOfLines={2}>
            {row.title || 'Untitled lesson'}
          </Text>
          <View style={styles.watchRow}>
            <Text style={styles.watchText}>{isVideo ? 'WATCH NOW' : 'OPEN LESSON'}</Text>
            <Ionicons name="arrow-forward" size={14} color="#F6D98D" />
          </View>
        </View>
      </Pressable>
    );
  };

  const renderBrowseCard = (card: BrowseCard, onPress: () => void) => (
    <Pressable key={card.key} style={styles.topicCard} onPress={onPress}>
      <LinearGradient
        colors={['#1A3557', '#254A73']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.topicIcon}
      >
        <Ionicons name="folder-open-outline" size={22} color="#fff" />
      </LinearGradient>
      <View style={styles.rowBody}>
        <Text style={styles.topicEyebrow}>LEARNING FOLDER</Text>
        <Text style={styles.topicTitle}>{card.label}</Text>
        <Text style={styles.topicSub}>{card.subtitle}</Text>
      </View>
      <View style={styles.cardArrow}>
        <Ionicons name="arrow-forward" size={16} color="#fff" />
      </View>
    </Pressable>
  );

  const renderHeader = (backLabel: string, title: string, subtitle: string) => (
    <>
      <Pressable style={styles.backRow} onPress={goBack} accessibilityRole="button">
        <Ionicons name="chevron-back" size={22} color={c.accent} />
        <Text style={[styles.backText, { color: c.accent }]}>{backLabel}</Text>
      </Pressable>
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: c.accent }]}>Abacus</Text>
        <Text style={[styles.title, { color: c.text }]}>{title}</Text>
        <Text style={[styles.lead, { color: c.textMuted }]}>{subtitle}</Text>
      </View>
    </>
  );

  const previewModal = (
    <LearningPathPreviewModal
      preview={preview}
      loading={previewLoading}
      landscapePending={landscapePending}
      onClose={closePreview}
    />
  );

  if (loading && !rows.length) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
        <LoadingView label="Loading videos…" />
      </SafeAreaView>
    );
  }

  if (selectedCategory && selectedLevel) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
        {renderHeader(
          selectedCategory.label,
          selectedLevel.label,
          `${countLabel(selectedLevel.items.length, 'video')} · ${selectedCategory.label}`,
        )}
        <FlatList
          data={selectedLevel.items}
          keyExtractor={(item) => String(item._id)}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={[styles.empty, { color: c.textMuted, borderColor: c.border }]}>
              No videos in this level yet.
            </Text>
          }
          renderItem={({ item, index }) => renderContentCard(item, index)}
        />
        {previewModal}
      </SafeAreaView>
    );
  }

  if (selectedCategory) {
    if (!selectedCategory.levels.length) {
      return (
        <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
          {renderHeader(
            'Video Classes',
            selectedCategory.label,
            countLabel(selectedCategory.items.length, 'video'),
          )}
          <FlatList
            data={selectedCategory.items}
            keyExtractor={(item) => String(item._id)}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: c.textMuted, borderColor: c.border }]}>
                No videos in this folder yet.
              </Text>
            }
            renderItem={({ item, index }) => renderContentCard(item, index)}
          />
          {previewModal}
        </SafeAreaView>
      );
    }
    const cards: BrowseCard[] = selectedCategory.levels.map((level) => ({
      key: level.key,
      label: level.label,
      subtitle: countLabel(level.items.length, 'video'),
    }));
    const videoCount = selectedCategory.levels.reduce((sum, level) => sum + level.items.length, 0);
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
        {renderHeader(
          'Video Classes',
          selectedCategory.label,
          `${countLabel(selectedCategory.levels.length, 'level')} · ${countLabel(videoCount, 'video')}`,
        )}
        <FlatList
          data={cards}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => renderBrowseCard(item, () => setLevelKey(item.key))}
        />
        {previewModal}
      </SafeAreaView>
    );
  }

  const categoryCards: BrowseCard[] = groups.map((group) => {
    const videoCount = group.levels.length
      ? group.levels.reduce((sum, level) => sum + level.items.length, 0)
      : group.items.length;
    return {
      key: group.key,
      label: group.label,
      subtitle: group.levels.length
        ? `${countLabel(group.levels.length, 'level')} · ${countLabel(videoCount, 'video')}`
        : countLabel(videoCount, 'video'),
    };
  });

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      {renderHeader(
        'Back to Abacus',
        'Video Classes',
        groups.length
          ? `${countLabel(groups.length, 'folder')} · ${countLabel(rows.length, 'video')}`
          : 'Videos in the folder you created.',
      )}
      {loadError ? (
        <LoadErrorView message={loadError} onRetry={() => void load()} />
      ) : categoryCards.length === 0 ? (
        <Text style={[styles.empty, { color: c.textMuted, borderColor: c.border }]}>
          No videos for Abacus yet.
        </Text>
      ) : (
        <FlatList
          data={categoryCards}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          renderItem={({ item }) =>
            renderBrowseCard(item, () => {
              setCategoryKey(item.key);
              setLevelKey(null);
            })
          }
        />
      )}
      {previewModal}
    </SafeAreaView>
  );
}

export function AbacusVideosScreen({ role }: { role: Role }) {
  return <AbacusPathsBrowse role={role} />;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  list: { paddingBottom: spacing.xl, paddingHorizontal: spacing.md },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 15, fontWeight: '600' },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: { fontSize: 26, fontWeight: '800', marginTop: 4 },
  lead: { fontSize: 14, marginTop: 8, lineHeight: 20 },
  empty: {
    marginTop: spacing.md,
    marginHorizontal: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    textAlign: 'center',
    lineHeight: 20,
  },
  rowBody: { flex: 1, minWidth: 0 },
  topicCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    marginBottom: 12,
    borderRadius: 18,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: 'rgba(212,175,90,0.18)',
  },
  topicIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topicEyebrow: {
    color: STREAMING_GOLD,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  topicTitle: { color: '#fff', fontSize: 17, fontWeight: '900', marginTop: 2 },
  topicSub: { color: STREAMING_TEXT_MUTED, fontSize: 12, marginTop: 2 },
  cardArrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.09)',
  },
  lessonCard: {
    minHeight: 124,
    flexDirection: 'row',
    borderRadius: 21,
    overflow: 'hidden',
    marginBottom: 12,
    backgroundColor: STREAMING_SURFACE,
    borderWidth: 1,
    borderColor: 'rgba(212,175,90,0.18)',
  },
  lessonArtwork: {
    width: 116,
    minHeight: 124,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lessonPlay: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6D98D',
  },
  lessonArtworkNumber: {
    position: 'absolute',
    left: 10,
    bottom: 8,
    color: 'rgba(255,255,255,0.78)',
    fontSize: 10,
    fontWeight: '900',
  },
  lessonBody: { flex: 1, paddingHorizontal: 14, paddingVertical: 13, justifyContent: 'center' },
  lessonEyebrow: {
    color: STREAMING_GOLD,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 5,
  },
  lessonTitle: { color: '#fff', fontSize: 15, lineHeight: 19, fontWeight: '800' },
  watchRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  watchText: { color: '#F6D98D', fontSize: 8, fontWeight: '900', letterSpacing: 1 },
});
