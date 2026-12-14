import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { SaButton, SaMessage } from '@/src/components/super-admin/form-ui';
import { deleteExam, fetchExamPerformanceReport, fetchSuperAdminExams, type Exam } from '@/src/lib/exam-api';
import { colors, radius, spacing } from '@/src/theme';

export function SuperAdminExamsManager() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [exams, setExams] = useState<Exam[]>([]);
  const [msg, setMsg] = useState('');
  const [reportGroup, setReportGroup] = useState<'student' | 'class' | 'school' | 'programme'>('programme');
  const [reportRows, setReportRows] = useState<Array<{ key: string; label: string; attempts: number; students: number; averagePercentage: number; pendingManual: number }>>([]);

  useEffect(() => {
    void fetchExamPerformanceReport(reportGroup)
      .then((data) => setReportRows(data?.rows || []))
      .catch(() => setReportRows([]));
  }, [reportGroup]);

  const hasLoadedRef = useRef(false);

  const [loadError, setLoadError] = useState('');
  const loadExams = useCallback(async () => {
    // Only show the blocking loader on first load; refocus refreshes silently.
    if (!hasLoadedRef.current) setLoading(true);
    try {
      const list = await fetchSuperAdminExams();
      hasLoadedRef.current = true;
      setExams(list);
      setLoadError('');
    } catch (e) {
      setLoadError(loadErrorMessage(e, 'exams'));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadExams();
    }, [loadExams]),
  );

  const openEdit = (exam: Exam) => {
    router.push({
      pathname: '/super-admin/exams/[examId]/edit',
      params: { examId: exam._id },
    });
  };

  const openExam = (exam: Exam) => {
    router.push({
      pathname: '/super-admin/exams/[examId]',
      params: { examId: exam._id },
    });
  };

  const onDeleteExam = (exam: Exam) => {
    Alert.alert('Delete exam?', exam.title, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await deleteExam(exam._id);
              await loadExams();
            } catch (e) {
              setMsg(e instanceof Error ? e.message : 'Delete failed');
            }
          })();
        },
      },
    ]);
  };

  if (loading) return <LoadingView label="Loading exams…" />;

  return (
    <View style={styles.wrap}>
      {msg ? <SaMessage text={msg} /> : null}

      <SaButton
        label="New exam"
        onPress={() => router.push('/super-admin/exams/create' as '/super-admin/exams/create')}
      />

      <Text style={styles.section}>Performance</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {(['programme', 'school', 'class', 'student'] as const).map((group) => (
          <Pressable key={group} onPress={() => setReportGroup(group)}>
            <Text style={[styles.link, reportGroup === group && { fontWeight: '800' }]}>{group}</Text>
          </Pressable>
        ))}
      </View>
      {reportRows.length === 0 ? (
        <Text style={styles.hint}>No submitted exams yet.</Text>
      ) : reportRows.slice(0, 12).map((row) => (
        <Text key={row.key} style={styles.hint}>
          {row.label}: {row.averagePercentage}% average · {row.attempts} attempts · {row.students} students
          {row.pendingManual ? ` · ${row.pendingManual} waiting` : ''}
        </Text>
      ))}

      <Text style={styles.section}>All exams ({exams.length})</Text>
      {loadError && exams.length === 0 ? (
        <LoadErrorView message={loadError} onRetry={() => void loadExams()} />
      ) : exams.length === 0 ? (
        <Text style={styles.hint}>No exams yet. Tap New exam to create one.</Text>
      ) : (
        exams.map((exam) => (
          <View key={exam._id} style={styles.card}>
            <Pressable style={styles.cardHead} onPress={() => openExam(exam)}>
              <View style={styles.cardText}>
                <Text style={styles.cardTitle}>{exam.title}</Text>
                <Text style={styles.cardMeta}>
                  {exam.productCode ? `${exam.productCode} · ` : ''}
                  {exam.examType} · {exam.duration} min · Class{' '}
                  {exam.classNumber || exam.assignedClasses?.join(', ')}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </Pressable>
            <View style={styles.cardActions}>
              <Pressable onPress={() => openExam(exam)}>
                <Text style={styles.link}>Manage questions</Text>
              </Pressable>
              <Pressable onPress={() => openEdit(exam)}>
                <Text style={styles.link}>Edit</Text>
              </Pressable>
              <Pressable onPress={() => onDeleteExam(exam)}>
                <Text style={styles.danger}>Delete</Text>
              </Pressable>
            </View>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: spacing['4'], gap: spacing['3'], paddingBottom: spacing['8'] },
  section: { fontSize: 16, fontWeight: '800', color: colors.navy, marginTop: 8 },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 18 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing['3'],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 10,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardText: { flex: 1, gap: 4 },
  cardTitle: { fontWeight: '800', color: colors.text, fontSize: 15 },
  cardMeta: { fontSize: 12, color: colors.textSecondary },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
  },
  link: { color: colors.emerald, fontWeight: '700', fontSize: 13 },
  danger: { color: '#dc2626', fontWeight: '700', fontSize: 13 },
});
