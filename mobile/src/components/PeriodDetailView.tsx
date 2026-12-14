import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import { useLearningPathPreview } from '@/src/hooks/useLearningPathPreview';
import { useRestorePortraitOnFocus } from '@/src/hooks/useRestorePortraitOnFocus';
import {
  fetchAdminPeriods,
  fetchStudentPeriods,
  fetchTeacherPeriods,
  markAdminPeriodComplete,
  markTeacherPeriodComplete,
  restudyAdminPeriod,
  restudyTeacherPeriod,
  toggleAdminPeriodContent,
  toggleTeacherPeriodContent,
  type PeriodContentItem,
  type SchoolPeriod,
} from '@/src/lib/periods';
import {
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import type { OttAudience } from '@/src/lib/ott-api';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  periodId: string;
  readOnly?: boolean;
  /** admin uses admin API; student uses student periods; teacher uses teacher API */
  mode?: 'admin' | 'student' | 'teacher';
};

function toItem(c: PeriodContentItem): LearningPathItem {
  return {
    _id: c.id,
    title: c.title,
    type: c.type,
    fileUrl: c.fileUrl,
    contentChannel: c.contentChannel,
  };
}

export function PeriodDetailView({ periodId, readOnly = false, mode = 'admin' }: Props) {
  const router = useRouter();
  useRestorePortraitOnFocus();
  const isReadOnly = readOnly;
  const [periods, setPeriods] = useState<SchoolPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const ottAudience: OttAudience =
    mode === 'student' ? 'student' : mode === 'teacher' ? 'teacher' : 'admin';
  const { preview, previewLoading, landscapePending, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience,
  });

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const list =
        mode === 'student'
          ? await fetchStudentPeriods()
          : mode === 'teacher'
            ? await fetchTeacherPeriods()
            : await fetchAdminPeriods();
      setPeriods(list);
    } catch (err) {
      setLoadError(loadErrorMessage(err, 'this period'));
    }
    setLoading(false);
  }, [mode]);

  useEffect(() => {
    void load();
  }, [load]);

  const period = useMemo(
    () => periods.find((p) => p.id === periodId) || null,
    [periods, periodId],
  );

  const doneSet = useMemo(
    () => new Set((period?.completedContentIds || []).map(String)),
    [period],
  );

  const openContent = (c: PeriodContentItem) => {
    openLearningPathItem(toItem(c));
  };

  const handleToggle = async (contentId: string, completed: boolean) => {
    if (!period || isReadOnly) return;
    setBusyId(contentId);
    try {
      const data =
        mode === 'teacher'
          ? await toggleTeacherPeriodContent(period.id, contentId, completed)
          : await toggleAdminPeriodContent(period.id, contentId, completed);
      setPeriods(data);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkPeriod = async () => {
    if (!period || isReadOnly) return;
    setBusyId('period-done');
    try {
      const data =
        mode === 'teacher'
          ? await markTeacherPeriodComplete(period.id)
          : await markAdminPeriodComplete(period.id);
      setPeriods(data);
      Alert.alert('Done', `${period.label} marked complete.`);
    } catch (e: unknown) {
      Alert.alert('Not ready', e instanceof Error ? e.message : 'Complete every item first');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestudy = async () => {
    if (!period || isReadOnly) return;
    setBusyId('restudy');
    try {
      const data =
        mode === 'teacher'
          ? await restudyTeacherPeriod(period.id)
          : await restudyAdminPeriod(period.id);
      setPeriods(data);
      Alert.alert('Re-study', `${period.label} progress was reset.`);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingView label="Loading period…" />;
  if (loadError) return <LoadErrorView message={loadError} onRetry={() => void load()} />;
  if (!period) {
    return (
      <View style={styles.center}>
        <Text style={styles.err}>Period not found</Text>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.link}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  const total = period.contents.length;
  const doneCount = period.completedCount ?? doneSet.size;
  const isComplete = !!period.isPeriodComplete;
  const documents = period.contents.filter((c) => isDocumentContent(toItem(c)));
  const pathVideos = period.contents.filter((c) => isLearningPathVideoContent(toItem(c)));
  const ottVideos = period.contents.filter((c) => isOttVideoContent(toItem(c)));
  const hasSubtopics =
    !!period.periodUseSubtopics && (period.subtopics?.length || 0) > 0;

  const renderContentBlock = (contents: PeriodContentItem[], keyPrefix: string) => {
    const docs = contents.filter((c) => isDocumentContent(toItem(c)));
    const paths = contents.filter((c) => isLearningPathVideoContent(toItem(c)));
    const ott = contents.filter((c) => isOttVideoContent(toItem(c)));
    return (
      <>
        {docs.length > 0 ? (
          <Section title="Textbooks" count={docs.length}>
            {docs.map((c) => (
              <MaterialRow
                key={`${keyPrefix}-${c.id}`}
                item={c}
                done={doneSet.has(String(c.id))}
                readOnly={isReadOnly || isComplete}
                busy={busyId === c.id}
                onOpen={() => openContent(c)}
                onToggle={(v) => void handleToggle(c.id, v)}
              />
            ))}
          </Section>
        ) : null}
        {paths.length + ott.length > 0 ? (
          <Section
            title="Videos"
            count={paths.length + ott.length}
            hint="Learning path plays here. OTT opens in the player."
          >
            {[...paths, ...ott].map((c) => (
              <MaterialRow
                key={`${keyPrefix}-${c.id}`}
                item={c}
                done={doneSet.has(String(c.id))}
                readOnly={isReadOnly || isComplete}
                busy={busyId === c.id}
                onOpen={() => openContent(c)}
                onToggle={(v) => void handleToggle(c.id, v)}
                sub={isOttVideoContent(toItem(c)) ? 'Viswam OTT' : 'Learning path'}
              />
            ))}
          </Section>
        ) : null}
      </>
    );
  };

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <PremiumHeader
        title={period.label}
        subtitle={period.productCode ? `${period.productCode} · ${doneCount}/${total} done` : `${doneCount}/${total} done`}
        badge={mode === 'student' ? 'Period' : mode === 'teacher' ? 'Teacher' : 'Admin'}
      />
      <Pressable onPress={() => router.back()} style={styles.back}>
        <Text style={styles.backText}>← Back</Text>
      </Pressable>

      {!isReadOnly && (
        <View style={styles.actions}>
          {period.canMarkPeriodComplete ? (
            <Pressable
              style={[styles.btn, styles.btnPrimary]}
              disabled={busyId === 'period-done'}
              onPress={() => void handleMarkPeriod()}
            >
              {busyId === 'period-done' ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnPrimaryText}>Mark period done</Text>
              )}
            </Pressable>
          ) : null}
          {(isComplete || doneCount > 0) && (
            <Pressable
              style={[styles.btn, styles.btnOutline]}
              disabled={busyId === 'restudy'}
              onPress={() => void handleRestudy()}
            >
              <Text style={styles.btnOutlineText}>Re-study</Text>
            </Pressable>
          )}
        </View>
      )}

      {hasSubtopics
        ? period.subtopics!.map((st) => (
            <View key={st.id} style={styles.subtopicBlock}>
              <Text style={styles.subtopicHeading}>{st.label}</Text>
              {st.contents.length === 0 ? (
                <Text style={styles.empty}>No videos in this subtopic yet.</Text>
              ) : (
                renderContentBlock(st.contents, st.id)
              )}
            </View>
          ))
        : renderContentBlock(period.contents, 'flat')}

      <LearningPathPreviewModal
        preview={preview}
        loading={previewLoading}
        landscapePending={landscapePending}
        onClose={closePreview}
      />

      {total === 0 ? (
        <Text style={styles.empty}>No content in this period yet.</Text>
      ) : null}
    </ScrollView>
  );
}

function Section({
  title,
  count,
  hint,
  children,
}: {
  title: string;
  count: number;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>
        {title} <Text style={styles.badge}>{count}</Text>
      </Text>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
      {children}
    </View>
  );
}

function MaterialRow({
  item,
  done,
  readOnly,
  busy,
  sub,
  onOpen,
  onToggle,
}: {
  item: PeriodContentItem;
  done: boolean;
  readOnly: boolean;
  busy: boolean;
  sub?: string;
  onOpen: () => void;
  onToggle: (completed: boolean) => void;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {item.title}
        </Text>
        <Text style={styles.cardSub}>
          {[item.subjectName, item.classNumber ? `Class ${item.classNumber}` : null, sub || item.type]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {done ? <Text style={styles.doneBadge}>✓ Done</Text> : null}
      </View>
      <View style={styles.cardActions}>
        <Pressable style={styles.cardBtn} onPress={onOpen}>
          <Text style={styles.cardBtnText}>Open</Text>
        </Pressable>
        {!readOnly ? (
          <Pressable
            style={[styles.cardBtn, styles.cardBtnAccent]}
            disabled={busy}
            onPress={() => onToggle(!done)}
          >
            {busy ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.cardBtnAccentText}>{done ? 'Undo' : 'Mark done'}</Text>
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg },
  err: { color: colors.text, fontSize: 16 },
  link: { color: colors.emerald, marginTop: 12, fontWeight: '600' },
  back: { paddingHorizontal: spacing.md, marginBottom: spacing.sm },
  backText: { color: colors.emerald, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: spacing.md, marginBottom: spacing.md },
  btn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.md },
  btnPrimary: { backgroundColor: colors.emerald },
  btnPrimaryText: { color: colors.white, fontWeight: '700' },
  btnOutline: { borderWidth: 1, borderColor: colors.border },
  btnOutlineText: { color: colors.text, fontWeight: '600' },
  section: { paddingHorizontal: spacing.md, marginTop: spacing.md },
  subtopicBlock: {
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  subtopicHeading: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.navy,
    marginBottom: spacing.sm,
    marginTop: spacing.sm,
  },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  badge: { fontSize: 14, color: colors.emerald, fontWeight: '600' },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: 4, marginBottom: 8 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
    overflow: 'hidden',
  },
  cardBody: { padding: spacing.md },
  cardTitle: { fontWeight: '600', color: colors.text },
  cardSub: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  doneBadge: { marginTop: 6, fontSize: 12, color: colors.emerald, fontWeight: '700' },
  cardActions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  cardBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  cardBtnText: { color: colors.text, fontWeight: '600' },
  cardBtnAccent: { backgroundColor: colors.emerald, borderLeftWidth: 1, borderLeftColor: colors.border },
  cardBtnAccentText: { color: colors.white, fontWeight: '700' },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
});
