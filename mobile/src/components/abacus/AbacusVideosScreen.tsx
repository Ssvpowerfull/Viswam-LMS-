import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { groupAbacusVideos } from '@/src/lib/abacus-video-groups';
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

  const load = useCallback(async () => {
    setLoading(true);
    const [pathRows, catalogRows] = await Promise.all([
      (role === 'student'
        ? fetchStudentLearningPathRows().then((r) => r.rows as AdminLearningPathRow[])
        : role === 'admin'
          ? fetchAdminLearningPaths()
          : fetchTeacherLearningPaths(undefined, { refresh: true }).then(flattenTeacherLearningPathRows)
      ).catch(() => [] as AdminLearningPathRow[]),
      fetchAbacusCatalog()
        .then((items) => sanitizeAbacusCatalog(items))
        .catch(() => [] as AbacusCategory[]),
    ]);
    setRows(pathRows.filter((row) => isAbacusLearningPathRow(row)));
    setCatalog(catalogRows);
    setLoading(false);
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => groupAbacusVideos(rows, catalog), [rows, catalog]);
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

  const renderContentCard = (row: AdminLearningPathRow) => {
    const item = toLearningItem(row);
    const kind = learningPathContentDisplayKind(item);
    const typeLabel = learningPathContentTypeLabel(item);
    const icon =
      kind === 'ott'
        ? 'download-outline'
        : kind === 'video'
          ? 'play-circle-outline'
          : 'document-text-outline';

    return (
      <Pressable
        key={String(row._id)}
        style={[styles.rowCard, { backgroundColor: c.surface, borderColor: c.border }]}
        onPress={() => openLearningPathItem(item)}
      >
        <View style={[styles.rowIconWrap, { backgroundColor: c.accentMuted }]}>
          <Ionicons name={icon} size={20} color={c.accent} />
        </View>
        <View style={styles.rowBody}>
          <Text style={[styles.rowTitle, { color: c.text }]}>{row.title || 'Untitled'}</Text>
          <Text style={[styles.rowSub, { color: c.textMuted }]}>
            {kind === 'ott' || isOttVideoContent(item) || isLearningPathVideoContent(item)
              ? `Video · ${typeLabel}`
              : isDocumentContent(item)
                ? `Document · ${typeLabel}`
                : typeLabel}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
      </Pressable>
    );
  };

  const renderBrowseCard = (card: BrowseCard, onPress: () => void) => (
    <Pressable
      key={card.key}
      style={[styles.folderCard, { backgroundColor: c.surface, borderColor: c.border }]}
      onPress={onPress}
    >
      <LinearGradient
        colors={['#047857', '#059669']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.folderIcon}
      >
        <Ionicons name="folder-open-outline" size={22} color="#fff" />
      </LinearGradient>
      <View style={styles.rowBody}>
        <Text style={[styles.folderTitle, { color: c.text }]}>{card.label}</Text>
        <Text style={[styles.rowSub, { color: c.textMuted }]}>{card.subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textMuted} />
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
          renderItem={({ item }) => renderContentCard(item)}
        />
        {previewModal}
      </SafeAreaView>
    );
  }

  if (selectedCategory) {
    const cards: BrowseCard[] = selectedCategory.levels.map((level) => ({
      key: level.key,
      label: level.label,
      subtitle: countLabel(level.items.length, 'video'),
    }));
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
        {renderHeader(
          'Categories',
          selectedCategory.label,
          `${countLabel(selectedCategory.levels.length, 'level')} · ${countLabel(selectedCategory.videoCount, 'video')}`,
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

  const categoryCards: BrowseCard[] = groups.map((group) => ({
    key: group.key,
    label: group.label,
    subtitle: `${countLabel(group.levels.length, 'level')} · ${countLabel(group.videoCount, 'video')}`,
  }));

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      {renderHeader(
        'Back to Abacus',
        'Video Classes',
        groups.length
          ? `${countLabel(groups.length, 'category')} · ${countLabel(rows.length, 'video')}`
          : 'Practice category, then level.',
      )}
      {categoryCards.length === 0 ? (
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
  folderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.sm,
  },
  folderIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderTitle: { fontSize: 16, fontWeight: '700' },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    gap: spacing.sm,
  },
  rowIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 16, fontWeight: '700' },
  rowSub: { fontSize: 12, marginTop: 4 },
});
