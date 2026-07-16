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
import { lmsAbacusHubPath } from '@/src/lib/abacus-navigation';
import { sortLearningPathContentRows } from '@/src/lib/catalog-order';
import { flattenTeacherLearningPathRows } from '@/src/lib/learning-paths-catalog';
import {
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  learningPathContentDisplayKind,
  learningPathContentTypeLabel,
  normalizeLearningPathItem,
} from '@/src/lib/learning-path-content';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import { fetchLicensedPathTopicFolders, type LicensedPathTopicFolder } from '@/src/lib/path-topic-folders';
import {
  isAbacusLearningPathRow,
  LMS_ABACUS_ASSIGNED_PRODUCT,
} from '@/src/lib/school-abacus';
import { fetchStudentLearningPathRows } from '@/src/lib/student';
import { fetchTeacherLearningPaths } from '@/src/lib/teacher-api';
import {
  childFolders,
  folderById,
  folderParentId,
  folderSubtitle,
  foldersForProductExact,
} from '@/src/lib/super-admin/paths-folder-tree';
import { colors, radius, spacing } from '@/src/theme';

type Role = 'student' | 'teacher';

type FolderGroup = {
  key: string;
  label: string;
  subtitle: string;
  folderId: string;
};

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
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<AdminLearningPathRow[]>([]);
  const [allPathFolders, setAllPathFolders] = useState<LicensedPathTopicFolder[]>([]);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);

  const { preview, previewLoading, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience: role,
  });

  const load = useCallback(async (refresh = false) => {
    if (!refresh) setLoading(true);

    const folderRole = role;
    const [pathRows, folders] = await Promise.all([
      role === 'student'
        ? fetchStudentLearningPathRows().then((r) => r.rows)
        : fetchTeacherLearningPaths(undefined, { refresh }).then(flattenTeacherLearningPathRows),
      fetchLicensedPathTopicFolders(folderRole, LMS_ABACUS_ASSIGNED_PRODUCT.productCode),
    ]);

    setRows(pathRows.filter((row) => isAbacusLearningPathRow(row)));
    setAllPathFolders(folders);
    setLoading(false);
  }, [role]);

  useEffect(() => {
    void load();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void load(true);
    }, [load]),
  );

  const productFolders = useMemo(
    () => foldersForProductExact(allPathFolders, LMS_ABACUS_ASSIGNED_PRODUCT.productCode),
    [allPathFolders],
  );

  const usesFolders = productFolders.length > 0;
  const currentPathFolder = useMemo(
    () => folderById(productFolders, currentFolderId),
    [productFolders, currentFolderId],
  );

  const folderChildGroups = useMemo((): FolderGroup[] => {
    if (!usesFolders) return [];
    return childFolders(productFolders, currentFolderId).map((folder) => {
      const videoCount = rows.filter(
        (row) => normalizePathTopicFolderId(row.pathTopicFolderId) === String(folder._id),
      ).length;
      return {
        key: `folder::${folder._id}`,
        label: folder.name,
        subtitle: folderSubtitle(folder._id, productFolders, videoCount),
        folderId: String(folder._id),
      };
    });
  }, [usesFolders, productFolders, currentFolderId, rows]);

  const folderItems = useMemo(() => {
    if (!currentFolderId) return [];
    return sortLearningPathContentRows(
      rows.filter(
        (row) => normalizePathTopicFolderId(row.pathTopicFolderId) === currentFolderId,
      ),
    );
  }, [currentFolderId, rows]);

  const folderAssignedCount = useMemo(
    () => rows.filter((row) => normalizePathTopicFolderId(row.pathTopicFolderId)).length,
    [rows],
  );

  const flatItems = useMemo(() => {
    if (usesFolders) return [];
    return sortLearningPathContentRows(rows);
  }, [usesFolders, rows]);

  const goBackToHub = useCallback(() => {
    router.push(lmsAbacusHubPath(role));
  }, [router, role]);

  const goFolderParent = useCallback(() => {
    if (!currentPathFolder) {
      setCurrentFolderId(null);
      return;
    }
    const parentId = folderParentId(currentPathFolder);
    setCurrentFolderId(parentId);
  }, [currentPathFolder]);

  useFocusEffect(
    useCallback(() => {
      const onBack = () => {
        if (currentFolderId) {
          goFolderParent();
          return true;
        }
        return false;
      };
      const sub = BackHandler.addEventListener('hardwareBackPress', onBack);
      return () => sub.remove();
    }, [currentFolderId, goFolderParent]),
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
        style={styles.rowCard}
        onPress={() => openLearningPathItem(item)}
      >
        <View style={styles.rowIconWrap}>
          <Ionicons name={icon} size={20} color={colors.emeraldDark} />
        </View>
        <View style={styles.rowBody}>
          <Text style={styles.rowTitle}>{row.title || 'Untitled'}</Text>
          <Text style={styles.rowSub}>
            {kind === 'ott' || isOttVideoContent(item) || isLearningPathVideoContent(item)
              ? `Video · ${typeLabel}`
              : isDocumentContent(item)
                ? `Document · ${typeLabel}`
                : typeLabel}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </Pressable>
    );
  };

  const renderFolderCard = (grp: FolderGroup) => (
    <Pressable
      key={grp.key}
      style={styles.folderCard}
      onPress={() => setCurrentFolderId(grp.folderId)}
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
        <Text style={styles.folderTitle}>{grp.label}</Text>
        <Text style={styles.rowSub}>{grp.subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );

  const renderHeader = (backLabel: string, onBack: () => void, title: string, subtitle: string) => (
    <>
      <Pressable style={styles.backRow} onPress={onBack} accessibilityRole="button">
        <Ionicons name="chevron-back" size={22} color={colors.emeraldDark} />
        <Text style={styles.backText}>{backLabel}</Text>
      </Pressable>
      <View style={styles.header}>
        <Text style={styles.eyebrow}>Abacus</Text>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.lead}>{subtitle}</Text>
      </View>
    </>
  );

  if (loading && !rows.length && !productFolders.length) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <LoadingView label="Loading videos…" />
      </SafeAreaView>
    );
  }

  if (usesFolders && currentFolderId && currentPathFolder) {
    const backLabel =
      folderById(productFolders, folderParentId(currentPathFolder))?.name || 'Video Classes';
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        {renderHeader(
          backLabel,
          goFolderParent,
          currentPathFolder.name,
          `${folderSubtitle(currentPathFolder._id, productFolders, folderItems.length)} · Abacus`,
        )}
        <FlatList
          data={folderChildGroups}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          ListFooterComponent={
            <>
              {folderItems.map((item) => renderContentCard(item))}
              {folderChildGroups.length === 0 && folderItems.length === 0 ? (
                <Text style={styles.empty}>No content in this folder yet.</Text>
              ) : null}
            </>
          }
          renderItem={({ item }) => renderFolderCard(item)}
        />
        <LearningPathPreviewModal preview={preview} loading={previewLoading} onClose={closePreview} />
      </SafeAreaView>
    );
  }

  if (usesFolders) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        {renderHeader(
          'Back to Abacus',
          goBackToHub,
          'Video Classes',
          `${folderChildGroups.length} folder${folderChildGroups.length === 1 ? '' : 's'} · ${folderAssignedCount} item${folderAssignedCount === 1 ? '' : 's'}`,
        )}
        <FlatList
          data={folderChildGroups}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <Text style={styles.empty}>No topic folders for Abacus yet.</Text>
          }
          renderItem={({ item }) => renderFolderCard(item)}
        />
        <LearningPathPreviewModal preview={preview} loading={previewLoading} onClose={closePreview} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {renderHeader(
        'Back to Abacus',
        goBackToHub,
        'Video Classes',
        'Lesson videos and learning materials for your level.',
      )}
      {loading ? (
        <LoadingView label="Loading videos…" />
      ) : !flatItems.length ? (
        <Text style={styles.empty}>No videos or lessons for Abacus yet.</Text>
      ) : (
        <FlatList
          data={flatItems}
          keyExtractor={(item) => String(item._id)}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => renderContentCard(item)}
        />
      )}
      <LearningPathPreviewModal preview={preview} loading={previewLoading} onClose={closePreview} />
    </SafeAreaView>
  );
}

export function AbacusVideosScreen({ role }: { role: Role }) {
  return <AbacusPathsBrowse role={role} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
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
  backText: { fontSize: 15, fontWeight: '600', color: colors.emeraldDark },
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
    color: colors.emeraldDark,
  },
  title: { fontSize: 26, fontWeight: '800', color: colors.navy, marginTop: 4 },
  lead: { fontSize: 14, color: colors.textMuted, marginTop: 8, lineHeight: 20 },
  empty: {
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  folderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  folderIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  folderTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  rowIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#ecfdf5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowBody: { flex: 1, minWidth: 0 },
  rowTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  rowSub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  unassignedBlock: { marginTop: spacing.lg },
  unassignedTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    marginBottom: spacing.sm,
  },
});
