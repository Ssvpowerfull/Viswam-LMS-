import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import { LoadingView } from '@/src/components/LoadingView';
import { useLearningPathPreview } from '@/src/hooks/useLearningPathPreview';
import { isAbacusProductRef } from '@/src/lib/school-abacus';
import { lmsAbacusHubPath } from '@/src/lib/abacus-navigation';
import {
  fetchDashboardBootstrap,
  fetchStudentSubjectContent,
  type StudentSubjectContentRow,
} from '@/src/lib/student';
import { fetchTeacherLearningPaths } from '@/src/lib/teacher-api';
import {
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  normalizeLearningPathItem,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import { colors, radius, spacing } from '@/src/theme';

type Role = 'student' | 'teacher';

function rowLabel(row: StudentSubjectContentRow): string {
  const item = normalizeLearningPathItem({
    _id: row._id,
    title: row.title,
    type: row.type || row.contentType,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    contentChannel: row.contentChannel,
  });
  if (isOttVideoContent(item) || isLearningPathVideoContent(item)) return 'Video · tap to play';
  if (isDocumentContent(item)) return 'Document · tap to open';
  return row.type || row.contentType || 'Content';
}

function AbacusStudentVideosScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<StudentSubjectContentRow[]>([]);
  const [subjectName, setSubjectName] = useState('Abacus');
  const { preview, previewLoading, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience: 'teacher',
  });

  const load = useCallback(async () => {
    setLoading(true);
    const bootstrap = await fetchDashboardBootstrap().catch(() => null);
    const subjects = bootstrap?.subjects || [];
    const abacusSubject = subjects.find((s) => isAbacusProductRef(s.name));
    const subjectId = String(abacusSubject?.id || abacusSubject?._id || '').trim();

    if (!subjectId) {
      setRows([]);
      setLoading(false);
      return;
    }

    if (abacusSubject?.name) setSubjectName(abacusSubject.name);
    const content = await fetchStudentSubjectContent(subjectId);
    setRows(content);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable
          style={styles.backRow}
          onPress={() => router.push(lmsAbacusHubPath('student'))}
          accessibilityRole="button"
        >
          <Ionicons name="chevron-back" size={22} color={colors.emeraldDark} />
          <Text style={styles.backText}>Back to Abacus</Text>
        </Pressable>

        <View style={styles.header}>
          <Text style={styles.eyebrow}>Abacus</Text>
          <Text style={styles.title}>Videos</Text>
          <Text style={styles.lead}>Lesson videos and learning materials for your level.</Text>
        </View>

        {loading ? (
          <LoadingView label="Loading videos…" />
        ) : !rows.length ? (
          <Text style={styles.empty}>
            No videos or lessons for {subjectName} yet. Check back after your teacher publishes content.
          </Text>
        ) : (
          <>
            <Text style={styles.meta}>
              {rows.length} item{rows.length === 1 ? '' : 's'} in {subjectName}
            </Text>
            {rows.map((row) => (
              <Pressable
                key={row._id}
                style={styles.rowCard}
                onPress={() =>
                  openLearningPathItem(
                    normalizeLearningPathItem({
                      _id: row._id,
                      title: row.title,
                      type: row.type || row.contentType,
                      fileUrl: row.fileUrl,
                      fileUrls: row.fileUrls,
                      contentChannel: row.contentChannel,
                    }),
                  )
                }
              >
                <Text style={styles.rowTitle}>{row.title || 'Untitled'}</Text>
                <Text style={styles.rowSub}>{rowLabel(row)}</Text>
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
      <LearningPathPreviewModal preview={preview} loading={previewLoading} onClose={closePreview} />
    </SafeAreaView>
  );
}

function AbacusTeacherVideosScreen() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<LearningPathItem[]>([]);
  const { preview, previewLoading, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience: 'teacher',
  });

  const load = useCallback(async () => {
    setLoading(true);
    const subjects = await fetchTeacherLearningPaths().catch(() => []);
    const items: LearningPathItem[] = [];
    for (const subject of subjects) {
      const productCode = subject.productCode || '';
      if (productCode && !isAbacusProductRef(productCode, subject.name)) continue;
      if (!productCode && !isAbacusProductRef(subject.name)) continue;
      for (const row of subject.vishwamEduContent || []) {
        items.push(
          normalizeLearningPathItem({
            _id: row._id,
            title: row.title,
            type: row.type || row.contentType,
            fileUrl: row.fileUrl,
            fileUrls: row.fileUrls,
            contentChannel: row.contentChannel,
          }),
        );
      }
    }
    setRows(items);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable
          style={styles.backRow}
          onPress={() => router.push(lmsAbacusHubPath('teacher'))}
          accessibilityRole="button"
        >
          <Ionicons name="chevron-back" size={22} color={colors.emeraldDark} />
          <Text style={styles.backText}>Back to Abacus</Text>
        </Pressable>

        <View style={styles.header}>
          <Text style={styles.eyebrow}>Abacus</Text>
          <Text style={styles.title}>Videos</Text>
          <Text style={styles.lead}>Lesson videos and learning materials by level.</Text>
        </View>

        {loading ? (
          <LoadingView label="Loading videos…" />
        ) : !rows.length ? (
          <Text style={styles.empty}>No videos or lessons for Abacus yet.</Text>
        ) : (
          <>
            <Text style={styles.meta}>
              {rows.length} item{rows.length === 1 ? '' : 's'}
            </Text>
            {rows.map((row) => (
              <Pressable
                key={String(row._id || row.id)}
                style={styles.rowCard}
                onPress={() => openLearningPathItem(row)}
              >
                <Text style={styles.rowTitle}>{row.title || 'Untitled'}</Text>
                <Text style={styles.rowSub}>
                  {isOttVideoContent(row) || isLearningPathVideoContent(row)
                    ? 'Video · tap to play'
                    : isDocumentContent(row)
                      ? 'Document · tap to open'
                      : 'Content'}
                </Text>
              </Pressable>
            ))}
          </>
        )}
      </ScrollView>
      <LearningPathPreviewModal preview={preview} loading={previewLoading} onClose={closePreview} />
    </SafeAreaView>
  );
}

export function AbacusVideosScreen({ role }: { role: Role }) {
  if (role === 'teacher') return <AbacusTeacherVideosScreen />;
  return <AbacusStudentVideosScreen />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingBottom: spacing.xl },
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
  meta: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    fontSize: 13,
    color: colors.textMuted,
  },
  empty: {
    marginHorizontal: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: 'dashed',
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  rowCard: {
    marginHorizontal: spacing.md,
    marginBottom: 10,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  rowSub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
});
