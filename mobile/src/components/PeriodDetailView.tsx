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
import { InlineContentPreview } from '@/src/components/InlineContentPreview';
import {
  fetchAdminPeriods,
  fetchStudentPeriods,
  fetchTeacherPeriods,
  markAdminPeriodComplete,
  restudyAdminPeriod,
  toggleAdminPeriodContent,
  type PeriodContentItem,
  type SchoolPeriod,
} from '@/src/lib/periods';
import {
  contentPlaybackUrl,
  getYouTubeEmbedUrl,
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  type LearningPathItem,
} from '@/src/lib/learning-path-content';
import { resolveMediaUrl } from '@/src/lib/media-url';
import { getPdfOpenUrl, resolvePdfPreviewUrl } from '@/src/lib/media-url';
import { colors, radius, spacing } from '@/src/theme';

type PreviewState = {
  title: string;
  mode: 'pdf' | 'youtube' | 'video';
  url: string;
  openExternalUrl?: string;
} | null;

type Props = {
  periodId: string;
  readOnly?: boolean;
  /** admin uses admin API; student uses student periods; teacher read-only */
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
  const isReadOnly = readOnly || mode === 'teacher';
  const [periods, setPeriods] = useState<SchoolPeriod[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const list =
      mode === 'student'
        ? await fetchStudentPeriods()
        : mode === 'teacher'
          ? await fetchTeacherPeriods()
          : await fetchAdminPeriods();
    setPeriods(list);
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
    const item = toItem(c);
    const url = contentPlaybackUrl(item);
    if (!url) return;
    if (isDocumentContent(item)) {
      void (async () => {
        const resolved = await resolvePdfPreviewUrl(url, c.title || 'preview.pdf');
        setPreview({
          title: c.title || 'Textbook',
          mode: 'pdf',
          url: resolved,
          openExternalUrl: getPdfOpenUrl(url),
        });
      })();
      return;
    }
    const embed = getYouTubeEmbedUrl(url);
    setPreview({
      title: c.title || 'Video',
      mode: embed ? 'youtube' : 'video',
      url: embed || resolveMediaUrl(url),
      openExternalUrl: url.startsWith('http') ? url : resolveMediaUrl(url),
    });
  };

  const handleToggle = async (contentId: string, completed: boolean) => {
    if (!period || isReadOnly) return;
    setBusyId(contentId);
    try {
      const data = await toggleAdminPeriodContent(period.id, contentId, completed);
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
      const data = await markAdminPeriodComplete(period.id);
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
      const data = await restudyAdminPeriod(period.id);
      setPeriods(data);
      Alert.alert('Re-study', `${period.label} progress was reset.`);
    } catch (e: unknown) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingView label="Loading period…" />;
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

      {documents.length > 0 ? (
        <Section title="Textbooks" count={documents.length}>
          {documents.map((c) => (
            <MaterialRow
              key={c.id}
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

      {pathVideos.length + ottVideos.length > 0 ? (
        <Section
          title="Videos"
          count={pathVideos.length + ottVideos.length}
          hint="Learning path plays here. OTT opens in the player."
        >
          {[...pathVideos, ...ottVideos].map((c) => (
            <MaterialRow
              key={c.id}
              item={c}
              done={doneSet.has(String(c.id))}
              readOnly={isReadOnly || isComplete}
              busy={busyId === c.id}
              onOpen={() => openContent(c)}
              onToggle={(v) => void handleToggle(c.id, v)}
              sub={
                isOttVideoContent(toItem(c)) ? 'Viswam OTT' : 'Learning path'
              }
            />
          ))}
        </Section>
      ) : null}

      <InlineContentPreview
        title={preview?.title || ''}
        mode={preview?.mode ?? null}
        url={preview?.url ?? null}
        openExternalUrl={preview?.openExternalUrl}
        onClose={() => setPreview(null)}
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
