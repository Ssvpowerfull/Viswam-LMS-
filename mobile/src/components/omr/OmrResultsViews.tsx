import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  adminListOmrAssessments,
  adminListOmrResults,
  studentListOmrResults,
  teacherListOmrAssessments,
  teacherListOmrResults,
  type OmrAssessment,
  type OmrQuestion,
  type OmrSheetResult,
} from '@/src/lib/omr-api';
import { isFromAccountParam } from '@/src/lib/account-navigation';
import { API_BASE_URL } from '@/src/lib/api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { layout } from '@/src/design-system/tokens/spacing';

export function formatPct(n?: number) {
  if (n == null || Number.isNaN(n)) return '—';
  return `${Math.round(n * 10) / 10}%`;
}

function fullImageUrl(imageUrl?: string) {
  if (!imageUrl) return undefined;
  return /^https?:\/\//i.test(imageUrl) ? imageUrl : `${API_BASE_URL}${imageUrl}`;
}

export function useOmrAccountBack(accountHref: string) {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromAccount = isFromAccountParam(from);
  return () => {
    if (fromAccount) {
      router.replace(accountHref as '/');
      return;
    }
    if (router.canGoBack()) router.back();
    else router.replace(accountHref as '/');
  };
}

function answersEqual(given: string[] = [], correct: string[] = []) {
  const norm = (arr: string[]) => [...new Set(arr.map((v) => String(v || '').toUpperCase().trim()))].sort();
  const g = norm(given);
  const c = norm(correct);
  return g.length === c.length && g.every((v, i) => v === c[i]);
}

/** Per-question given-vs-correct breakdown + the scanned sheet image, for
 * reviewing a single OMR sheet against the super admin's answer key. */
export function OmrSheetDetailModal({
  sheet,
  questions,
  visible,
  onClose,
}: {
  sheet: OmrSheetResult | null;
  questions: OmrQuestion[];
  visible: boolean;
  onClose: () => void;
}) {
  const { colors, styles } = useOmrStyles();
  if (!sheet) return null;

  const rows = questions.map((q) => {
    const given = sheet.answers?.[String(q.number)] || [];
    const correct = q.correctAnswers || [];
    const skipped = given.length === 0;
    const correctFlag = !skipped && answersEqual(given, correct);
    return { q, given, correct, skipped, correctFlag };
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.header}>
          <Pressable style={styles.backBtn} onPress={onClose} accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.headerText}>
            <Text style={styles.title}>{sheet.studentName || sheet.rollNumber || 'Sheet detail'}</Text>
            <Text style={styles.subtitle}>
              {sheet.marksObtained != null ? `${sheet.marksObtained}/${sheet.totalMarks ?? '—'}` : 'Pending'} ·{' '}
              {formatPct(sheet.percentage)}
            </Text>
          </View>
        </View>
        <ScrollView contentContainerStyle={styles.body}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {fullImageUrl(sheet.imageUrl) ? (
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.cardMeta}>Original</Text>
                <Image
                  source={{ uri: fullImageUrl(sheet.imageUrl) }}
                  style={{ width: '100%', height: 280, borderRadius: 14, backgroundColor: colors.surface }}
                  resizeMode="contain"
                />
              </View>
            ) : null}
            {fullImageUrl(sheet.correctedImageUrl) ? (
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.cardMeta}>Corrected</Text>
                <Image
                  source={{ uri: fullImageUrl(sheet.correctedImageUrl) }}
                  style={{ width: '100%', height: 280, borderRadius: 14, backgroundColor: colors.surface }}
                  resizeMode="contain"
                />
              </View>
            ) : null}
          </View>

          <View style={styles.card}>
            <Text style={styles.cardTitle}>Scan details</Text>
            <Text style={styles.cardMeta}>
              Roll number: {sheet.rollNumber || '—'}
              {sheet.studentFound === false ? '  ⚠ student not found' : ''}
            </Text>
            <Text style={styles.cardMeta}>
              Program: {sheet.scannedProgram || '—'}
              {sheet.programMismatch ? '  ⚠ mismatch vs. selected paper' : ''}
            </Text>
            <Text style={styles.cardMeta}>
              Test name: {sheet.scannedTestName || '—'}
              {sheet.testNameMismatch ? '  ⚠ mismatch vs. selected paper' : ''}
            </Text>
            <Text style={styles.cardMeta}>Source: {sheet.scanSource === 'scanned' ? 'Auto-scanned' : 'Manual entry'}</Text>
            {sheet.scanWarnings?.length ? (
              <Text style={styles.cardMeta}>Warnings: {sheet.scanWarnings.join(', ')}</Text>
            ) : null}
          </View>

          <Text style={styles.cardTitle}>Answers vs. key ({questions.length} questions)</Text>
          {rows.map(({ q, given, correct, skipped, correctFlag }) => (
            <View
              key={q.number}
              style={[
                styles.card,
                {
                  borderColor: skipped ? colors.border : correctFlag ? '#1E7B52' : '#B3261E',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingVertical: 10,
                },
              ]}
            >
              <Text style={[styles.cardTitle, { flex: 0.5 }]}>Q{q.number}</Text>
              <Text style={[styles.cardMeta, { flex: 1 }]}>Given: {given.length ? given.join(', ') : '—'}</Text>
              <Text style={[styles.cardMeta, { flex: 1 }]}>Key: {correct.join(', ')}</Text>
              <Ionicons
                name={skipped ? 'remove-circle-outline' : correctFlag ? 'checkmark-circle' : 'close-circle'}
                size={20}
                color={skipped ? colors.textMuted : correctFlag ? '#1E7B52' : '#B3261E'}
              />
            </View>
          ))}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function rankLine(r: OmrSheetResult) {
  const parts: string[] = [];
  if (r.rankSection != null) parts.push(`Sec #${r.rankSection}`);
  if (r.rankClass != null) parts.push(`Class #${r.rankClass}`);
  if (r.rankSchool != null) parts.push(`School #${r.rankSchool}`);
  return parts.join(' · ') || null;
}

export function useOmrStyles() {
  const { colors, isDark } = useAppAppearance();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: colors.bg },
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          paddingHorizontal: layout.screenPadding,
          paddingVertical: 12,
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: colors.border,
        },
        backBtn: {
          width: 40,
          height: 40,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : colors.surface,
        },
        headerText: { flex: 1, gap: 2 },
        title: { color: colors.text, fontSize: 18, fontWeight: '800' },
        subtitle: { color: colors.textMuted, fontSize: 12 },
        body: { padding: layout.screenPadding, paddingBottom: 40, gap: 10 },
        card: {
          borderRadius: 14,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface,
          padding: 14,
          gap: 6,
        },
        cardPressed: { opacity: 0.88 },
        cardTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
        cardMeta: { color: colors.textMuted, fontSize: 12, lineHeight: 17 },
        score: { color: colors.accent, fontSize: 16, fontWeight: '800' },
        empty: {
          marginTop: 40,
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 24,
        },
        emptyTitle: { color: colors.text, fontSize: 16, fontWeight: '800', textAlign: 'center' },
        emptySub: { color: colors.textMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
        row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
      }),
    [colors, isDark],
  );
  return { colors, styles };
}

export function ScreenChrome({
  title,
  subtitle,
  onBack,
  children,
  refreshing,
  onRefresh,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const { colors, styles } = useOmrStyles();
  const router = useRouter();
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          style={styles.backBtn}
          onPress={onBack || (() => router.back())}
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <Text style={styles.title}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
      </View>
      <ScrollView
        contentContainerStyle={styles.body}
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
          ) : undefined
        }
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function ResultCard({ row, onPress }: { row: OmrSheetResult; onPress?: () => void }) {
  const { colors, styles } = useOmrStyles();
  const name =
    row.studentName ||
    (row.rollNumber ? `Roll ${row.rollNumber}` : null) ||
    row.assessment?.name ||
    'OMR result';
  const ranks = rankLine(row);
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.row}>
        <Text style={[styles.cardTitle, { flex: 1 }]}>{name}</Text>
        <Text style={styles.score}>
          {row.marksObtained != null ? `${row.marksObtained}/${row.totalMarks ?? '—'}` : 'Pending'}
        </Text>
      </View>
      <Text style={styles.cardMeta}>
        {[
          row.assessment?.name,
          row.assessment?.subject || row.classNumber ? `Class ${row.classNumber || row.assessment?.classNumber || ''}` : null,
          row.section ? `Sec ${row.section}` : null,
          row.status,
          formatPct(row.percentage),
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {ranks ? <Text style={styles.cardMeta}>{ranks}</Text> : null}
      {row.programMismatch || row.testNameMismatch ? (
        <Text style={[styles.cardMeta, { color: colors.danger }]}>⚠ Program/Test name mismatch</Text>
      ) : null}
      {onPress ? <Text style={styles.cardMeta}>Tap to view scanned sheet & answer breakdown</Text> : null}
    </Pressable>
  );
}

export function AssessmentPickCard({
  row,
  onPress,
}: {
  row: OmrAssessment;
  onPress: () => void;
}) {
  const { colors, styles } = useOmrStyles();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.cardTitle}>{row.name}</Text>
          <Text style={styles.cardMeta}>
            {[row.productCode, `Class ${row.classNumber}`, row.subject, row.status]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

export function StudentOmrResultsScreen() {
  const { styles } = useOmrStyles();
  const onBack = useOmrAccountBack('/student/profile');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rows, setRows] = useState<OmrSheetResult[]>([]);
  const [detailSheet, setDetailSheet] = useState<OmrSheetResult | null>(null);

  const load = useCallback(async (soft?: boolean) => {
    if (soft) setRefreshing(true);
    else setLoading(true);
    try {
      setRows(await studentListOmrResults());
    } catch {
      setRows([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ScreenChrome
      title="OMR Results"
      subtitle="Your scored answer sheets"
      onBack={onBack}
      refreshing={refreshing}
      onRefresh={() => void load(true)}
    >
      {loading ? (
        <ActivityIndicator />
      ) : rows.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No results yet</Text>
          <Text style={styles.emptySub}>
            When your teacher scans and links your roll number, results will appear here.
          </Text>
        </View>
      ) : (
        rows.map((r) => <ResultCard key={r.id} row={r} onPress={() => setDetailSheet(r)} />)
      )}
      <OmrSheetDetailModal
        sheet={detailSheet}
        questions={detailSheet?.assessment?.questions || []}
        visible={!!detailSheet}
        onClose={() => setDetailSheet(null)}
      />
    </ScreenChrome>
  );
}

function AssessmentResultsHub({
  title,
  loadAssessments,
  loadResults,
  accountHref,
}: {
  title: string;
  loadAssessments: () => Promise<OmrAssessment[]>;
  loadResults: (assessmentId: string) => Promise<OmrSheetResult[]>;
  accountHref: string;
}) {
  const { styles } = useOmrStyles();
  const onBackToAccount = useOmrAccountBack(accountHref);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [assessments, setAssessments] = useState<OmrAssessment[]>([]);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [results, setResults] = useState<OmrSheetResult[]>([]);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [detailSheet, setDetailSheet] = useState<OmrSheetResult | null>(null);

  const load = useCallback(
    async (soft?: boolean) => {
      if (soft) setRefreshing(true);
      else setLoading(true);
      try {
        setAssessments(await loadAssessments());
      } catch {
        setAssessments([]);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [loadAssessments],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const openResults = async (row: OmrAssessment) => {
    setSelected(row);
    setResultsLoading(true);
    try {
      setResults(await loadResults(row.id));
    } catch {
      setResults([]);
    } finally {
      setResultsLoading(false);
    }
  };

  if (selected) {
    return (
      <ScreenChrome
        title={selected.name}
        subtitle="Results & ranks"
        onBack={() => {
          setSelected(null);
          setResults([]);
        }}
        refreshing={refreshing}
        onRefresh={() => void openResults(selected)}
      >
        {resultsLoading ? (
          <ActivityIndicator />
        ) : results.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No sheets yet</Text>
            <Text style={styles.emptySub}>Teachers have not submitted scanned sheets for this assessment.</Text>
          </View>
        ) : (
          results.map((r) => <ResultCard key={r.id} row={r} onPress={() => setDetailSheet(r)} />)
        )}
        <OmrSheetDetailModal
          sheet={detailSheet}
          questions={selected.questions || []}
          visible={!!detailSheet}
          onClose={() => setDetailSheet(null)}
        />
      </ScreenChrome>
    );
  }

  return (
    <ScreenChrome
      title={title}
      subtitle="Choose an assessment"
      onBack={onBackToAccount}
      refreshing={refreshing}
      onRefresh={() => void load(true)}
    >
      {loading ? (
        <ActivityIndicator />
      ) : assessments.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No OMR assessments</Text>
          <Text style={styles.emptySub}>
            Super Admin must publish an assessment and assign your school first.
          </Text>
        </View>
      ) : (
        assessments.map((a) => (
          <AssessmentPickCard key={a.id} row={a} onPress={() => void openResults(a)} />
        ))
      )}
    </ScreenChrome>
  );
}

export function AdminOmrResultsScreen() {
  return (
    <AssessmentResultsHub
      title="OMR Results"
      accountHref="/admin/profile"
      loadAssessments={adminListOmrAssessments}
      loadResults={adminListOmrResults}
    />
  );
}

export function TeacherOmrResultsScreen() {
  return (
    <AssessmentResultsHub
      title="OMR Results"
      accountHref="/teacher/profile"
      loadAssessments={() => teacherListOmrAssessments()}
      loadResults={(id) => teacherListOmrResults(id)}
    />
  );
}
