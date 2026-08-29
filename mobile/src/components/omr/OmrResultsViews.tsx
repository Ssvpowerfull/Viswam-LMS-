import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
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
  adminGetOmrTestReport,
  adminClearOmrResults,
  adminListOmrAssessments,
  adminListOmrResults,
  adminListOmrTestReports,
  studentListOmrAssessments,
  studentListOmrResults,
  teacherGetOmrTestReport,
  teacherClearOmrResults,
  teacherListOmrAssessments,
  teacherListOmrResults,
  teacherListOmrTestReports,
  type OmrAssessment,
  type OmrQuestion,
  type OmrSheetResult,
  type OmrTestReport,
  type OmrTestReportGroup,
} from '@/src/lib/omr-api';
import { downloadOmrTestReportCsv } from '@/src/lib/omr-test-report-csv';
import { downloadOmrResultsCsv, subjectsFromResults } from '@/src/lib/omr-results-csv';
import {
  assessmentsInTestClass,
  classFolderLabel,
  listOmrClassFoldersForReportTest,
  listOmrClassFoldersForTest,
  listOmrTestFoldersFromAssessments,
  listOmrTestFoldersFromReportGroups,
  reportGroupsInTestClass,
  type OmrBrowseLevel,
} from '@/src/lib/omr-browse-folders';
import { isFromAccountParam } from '@/src/lib/account-navigation';
import { API_BASE_URL } from '@/src/lib/api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { layout } from '@/src/design-system/tokens/spacing';

export function formatPct(n?: number) {
  if (n == null || Number.isNaN(n)) return '—';
  return `${Math.round(n * 10) / 10}%`;
}

export function formatSubjectMarksLine(
  marks?: Record<string, { obtained: number; total: number }>,
): string | null {
  const entries = Object.entries(marks || {}).filter(([subject]) => subject);
  if (!entries.length) return null;
  return entries.map(([subject, m]) => `${subject} ${m.obtained}/${m.total}`).join(' · ');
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
              {[
                sheet.schoolName || null,
                sheet.marksObtained != null ? `${sheet.marksObtained}/${sheet.totalMarks ?? '—'}` : 'Pending',
                formatPct(sheet.percentage),
              ]
                .filter(Boolean)
                .join(' · ')}
              {formatSubjectMarksLine(sheet.subjectMarks) ? `\n${formatSubjectMarksLine(sheet.subjectMarks)}` : ''}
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
  const handleBack = useCallback(() => {
    if (onBack) onBack();
    else router.back();
  }, [onBack, router]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      handleBack();
      return true;
    });
    return () => sub.remove();
  }, [handleBack]);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable
          style={styles.backBtn}
          onPress={handleBack}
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

function ResultCard({
  row,
  onPress,
  selectionMode = false,
  selected = false,
}: {
  row: OmrSheetResult;
  onPress?: () => void;
  selectionMode?: boolean;
  selected?: boolean;
}) {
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
        {selectionMode ? (
          <Ionicons
            name={selected ? 'checkbox' : 'square-outline'}
            size={22}
            color={selected ? colors.accent : colors.textMuted}
          />
        ) : null}
        <Text style={[styles.cardTitle, { flex: 1 }]}>{name}</Text>
        <Text style={styles.score}>
          {row.marksObtained != null ? `${row.marksObtained}/${row.totalMarks ?? '—'}` : 'Pending'}
        </Text>
      </View>
      <Text style={styles.cardMeta}>
        {[
          row.schoolName || null,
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
      {formatSubjectMarksLine(row.subjectMarks) ? (
        <Text style={styles.cardMeta}>{formatSubjectMarksLine(row.subjectMarks)}</Text>
      ) : null}
      {row.programMismatch || row.testNameMismatch ? (
        <Text style={[styles.cardMeta, { color: colors.danger }]}>⚠ Program/Test name mismatch</Text>
      ) : null}
      {onPress ? (
        <Text style={styles.cardMeta}>
          {selectionMode ? 'Tap to select this result' : 'Tap to view scanned sheet & answer breakdown'}
        </Text>
      ) : null}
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

export function FolderPickCard({
  title,
  subtitle,
  onPress,
}: {
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const { colors, styles } = useOmrStyles();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.row}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 12,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.accentMuted || 'rgba(212,160,23,0.15)',
            marginRight: 4,
          }}
        >
          <Ionicons name="folder" size={20} color={colors.accent} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.cardTitle}>{title}</Text>
          <Text style={styles.cardMeta}>{subtitle}</Text>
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
  const [papers, setPapers] = useState<OmrAssessment[]>([]);
  const [rows, setRows] = useState<OmrSheetResult[]>([]);
  const [detailSheet, setDetailSheet] = useState<OmrSheetResult | null>(null);
  const [browse, setBrowse] = useState<OmrBrowseLevel>({ level: 'tests' });

  const load = useCallback(async (soft?: boolean) => {
    if (soft) setRefreshing(true);
    else setLoading(true);
    try {
      const [nextPapers, nextRows] = await Promise.all([
        studentListOmrAssessments().catch(() => [] as OmrAssessment[]),
        studentListOmrResults().catch(() => [] as OmrSheetResult[]),
      ]);
      setPapers(nextPapers);
      setRows(nextRows);
    } catch {
      setPapers([]);
      setRows([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const testFolders = useMemo(() => listOmrTestFoldersFromAssessments(papers), [papers]);
  const classFolders = useMemo(
    () =>
      browse.level === 'classes' || browse.level === 'items'
        ? listOmrClassFoldersForTest(papers, browse.testName)
        : [],
    [browse, papers],
  );
  const classPapers = useMemo(
    () =>
      browse.level === 'items'
        ? assessmentsInTestClass(papers, browse.testName, browse.classNumber)
        : [],
    [browse, papers],
  );

  const papersBack = () => {
    if (browse.level === 'items') {
      setBrowse({ level: 'classes', testName: browse.testName });
      return;
    }
    if (browse.level === 'classes') {
      setBrowse({ level: 'tests' });
      return;
    }
    onBack();
  };

  const papersSubtitle =
    browse.level === 'items'
      ? `${browse.testName} · ${classFolderLabel(browse.classNumber)}`
      : browse.level === 'classes'
        ? browse.testName
        : 'Published papers and your scored sheets';

  return (
    <ScreenChrome
      title="OMR"
      subtitle={papersSubtitle}
      onBack={papersBack}
      refreshing={refreshing}
      onRefresh={() => void load(true)}
    >
      {loading ? (
        <ActivityIndicator />
      ) : (
        <>
          <Text style={[styles.cardTitle, { marginBottom: 8 }]}>
            {browse.level === 'tests'
              ? 'Tests'
              : browse.level === 'classes'
                ? 'Classes'
                : 'Published papers'}
          </Text>
          {papers.length === 0 ? (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No papers yet</Text>
              <Text style={styles.emptySub}>
                Published OMR papers for your class and school programs will appear here.
              </Text>
            </View>
          ) : browse.level === 'tests' ? (
            testFolders.map((folder) => (
              <FolderPickCard
                key={folder.testName}
                title={folder.testName}
                subtitle={`${folder.classCount} class${folder.classCount === 1 ? '' : 'es'} · ${folder.itemCount} paper${folder.itemCount === 1 ? '' : 's'}`}
                onPress={() => setBrowse({ level: 'classes', testName: folder.testName })}
              />
            ))
          ) : browse.level === 'classes' ? (
            classFolders.map((folder) => (
              <FolderPickCard
                key={folder.classNumber}
                title={classFolderLabel(folder.classNumber)}
                subtitle={`${folder.itemCount} paper${folder.itemCount === 1 ? '' : 's'}`}
                onPress={() =>
                  setBrowse({
                    level: 'items',
                    testName: browse.testName,
                    classNumber: folder.classNumber,
                  })
                }
              />
            ))
          ) : (
            classPapers.map((a) => (
              <View key={a.id} style={styles.card}>
                <Text style={styles.cardTitle}>{a.name}</Text>
                <Text style={styles.cardMeta}>
                  {[a.productName || a.productCode, a.classNumber ? `Class ${a.classNumber}` : null, a.subject]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </View>
            ))
          )}
          {browse.level === 'tests' ? (
            <>
              <Text style={[styles.cardTitle, { marginTop: 16, marginBottom: 8 }]}>Your results</Text>
              {rows.length === 0 ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyTitle}>No results yet</Text>
                  <Text style={styles.emptySub}>
                    When your teacher scans and links your roll number, results will appear here.
                  </Text>
                </View>
              ) : (
                rows.map((r) => <ResultCard key={r.id} row={r} onPress={() => setDetailSheet(r)} />)
              )}
            </>
          ) : null}
        </>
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

function ModeToggle({
  mode,
  onChange,
}: {
  mode: 'subject' | 'report';
  onChange: (mode: 'subject' | 'report') => void;
}) {
  const { colors, isDark } = useAppAppearance();
  return (
    <View
      style={{
        flexDirection: 'row',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        overflow: 'hidden',
        marginBottom: 4,
      }}
    >
      {(['subject', 'report'] as const).map((m) => (
        <Pressable
          key={m}
          onPress={() => onChange(m)}
          style={{
            flex: 1,
            paddingVertical: 10,
            alignItems: 'center',
            backgroundColor: mode === m ? colors.accent : isDark ? 'rgba(255,255,255,0.06)' : colors.surface,
          }}
        >
          <Text style={{ color: mode === m ? '#fff' : colors.text, fontWeight: '700', fontSize: 13 }}>
            {m === 'subject' ? 'By Subject' : 'Test Report'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function TestReportGroupCard({ row, onPress }: { row: OmrTestReportGroup; onPress: () => void }) {
  const { colors, styles } = useOmrStyles();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}>
      <View style={styles.row}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={styles.cardTitle}>{row.name}</Text>
          <Text style={styles.cardMeta}>
            {[
              row.classNumber ? `Class ${row.classNumber}` : null,
              row.program || null,
              row.subjects.join(', '),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Pressable>
  );
}

const reportTableStyles = StyleSheet.create({
  row: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: 8 },
  headerRow: { borderBottomWidth: 1 },
  cell: { width: 90, paddingHorizontal: 6, fontSize: 12 },
  rollCell: { width: 120 },
  headerText: { fontWeight: '800' },
  schoolCell: { width: 140 },
});

/** Combined subject-by-subject table for one Test Name + Program, matching
 * the paper test-tracking sheet — Roll No, one column per subject, Total,
 * %, Rank — plus a CSV export of the same layout. */
function TestReportTable({ report }: { report: OmrTestReport }) {
  const { colors, styles } = useOmrStyles();
  const [downloading, setDownloading] = useState(false);

  const onDownload = async () => {
    setDownloading(true);
    try {
      await downloadOmrTestReportCsv(report);
      Alert.alert('CSV ready', 'Use the share sheet to save the file to Downloads or Files.');
    } catch (e) {
      Alert.alert('Download failed', e instanceof Error ? e.message : 'Could not save the CSV.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <View style={{ gap: 10 }}>
      <Pressable
        onPress={onDownload}
        disabled={downloading}
        style={({ pressed }) => [
          styles.card,
          {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            opacity: downloading ? 0.6 : pressed ? 0.88 : 1,
          },
        ]}
      >
        <Ionicons name="download-outline" size={18} color={colors.accent} />
        <Text style={[styles.cardTitle, { color: colors.accent }]}>
          {downloading ? 'Saving…' : 'Download CSV'}
        </Text>
      </Pressable>

      {report.rows.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No results yet</Text>
          <Text style={styles.emptySub}>No scanned sheets found for this test.</Text>
        </View>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator>
          <View>
            <View style={[reportTableStyles.row, reportTableStyles.headerRow, { borderColor: colors.border }]}>
              <Text
                style={[reportTableStyles.cell, reportTableStyles.rollCell, reportTableStyles.headerText, { color: colors.text }]}
              >
                Roll No
              </Text>
              <Text
                style={[reportTableStyles.cell, reportTableStyles.schoolCell, reportTableStyles.headerText, { color: colors.text }]}
              >
                School
              </Text>
              {report.subjects.map((subject) => (
                <Text
                  key={subject}
                  style={[reportTableStyles.cell, reportTableStyles.headerText, { color: colors.text }]}
                >
                  {subject}
                </Text>
              ))}
              <Text style={[reportTableStyles.cell, reportTableStyles.headerText, { color: colors.text }]}>Total</Text>
              <Text style={[reportTableStyles.cell, reportTableStyles.headerText, { color: colors.text }]}>%</Text>
              <Text style={[reportTableStyles.cell, reportTableStyles.headerText, { color: colors.text }]}>Rank</Text>
            </View>
            {report.rows.map((row, idx) => (
              <View
                key={`${row.schoolName || ''}-${row.rollNumber || idx}`}
                style={[
                  reportTableStyles.row,
                  { borderColor: colors.border, backgroundColor: idx % 2 ? colors.surface : 'transparent' },
                ]}
              >
                <Text
                  style={[reportTableStyles.cell, reportTableStyles.rollCell, { color: colors.text }]}
                  numberOfLines={2}
                >
                  {row.rollNumber || '—'}
                  {row.studentName ? `\n${row.studentName}` : ''}
                </Text>
                <Text
                  style={[reportTableStyles.cell, reportTableStyles.schoolCell, { color: colors.textMuted }]}
                  numberOfLines={2}
                >
                  {row.schoolName || '—'}
                </Text>
                {report.subjects.map((subject) => (
                  <Text key={subject} style={[reportTableStyles.cell, { color: colors.textMuted }]}>
                    {row.marks[subject]
                      ? `${row.marks[subject].obtained}/${row.marks[subject].total}`
                      : '—'}
                  </Text>
                ))}
                <Text style={[reportTableStyles.cell, { color: colors.text, fontWeight: '700' }]}>{row.total}</Text>
                <Text style={[reportTableStyles.cell, { color: colors.textMuted }]}>{formatPct(row.percentage)}</Text>
                <Text style={[reportTableStyles.cell, { color: colors.accent, fontWeight: '700' }]}>#{row.rank}</Text>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

function AssessmentResultsHub({
  title,
  loadAssessments,
  loadResults,
  clearResults,
  allowResultSelection = false,
  accountHref,
  loadTestReportGroups,
  loadTestReport,
}: {
  title: string;
  loadAssessments: () => Promise<OmrAssessment[]>;
  loadResults: (assessmentId: string) => Promise<OmrSheetResult[]>;
  clearResults: (assessmentId: string, sheetIds?: string[]) => Promise<number>;
  allowResultSelection?: boolean;
  accountHref: string;
  loadTestReportGroups: () => Promise<OmrTestReportGroup[]>;
  loadTestReport: (
    group: Pick<OmrTestReportGroup, 'testName' | 'program' | 'classNumber'>,
  ) => Promise<OmrTestReport>;
}) {
  const { colors, styles } = useOmrStyles();
  const onBackToAccount = useOmrAccountBack(accountHref);
  const [mode, setMode] = useState<'subject' | 'report'>('subject');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [assessments, setAssessments] = useState<OmrAssessment[]>([]);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [results, setResults] = useState<OmrSheetResult[]>([]);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [detailSheet, setDetailSheet] = useState<OmrSheetResult | null>(null);
  const [resultsDownloading, setResultsDownloading] = useState(false);
  const [resultsClearing, setResultsClearing] = useState(false);
  const [selectingResults, setSelectingResults] = useState(false);
  const [selectedResultIds, setSelectedResultIds] = useState<Set<string>>(() => new Set());

  const [reportGroups, setReportGroups] = useState<OmrTestReportGroup[]>([]);
  const [reportGroupsLoading, setReportGroupsLoading] = useState(true);
  const [selectedGroup, setSelectedGroup] = useState<OmrTestReportGroup | null>(null);
  const [report, setReport] = useState<OmrTestReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [subjectBrowse, setSubjectBrowse] = useState<OmrBrowseLevel>({ level: 'tests' });
  const [reportBrowse, setReportBrowse] = useState<OmrBrowseLevel>({ level: 'tests' });

  const subjectTestFolders = useMemo(
    () => listOmrTestFoldersFromAssessments(assessments),
    [assessments],
  );
  const subjectClassFolders = useMemo(
    () =>
      subjectBrowse.level === 'classes' || subjectBrowse.level === 'items'
        ? listOmrClassFoldersForTest(assessments, subjectBrowse.testName)
        : [],
    [assessments, subjectBrowse],
  );
  const subjectClassAssessments = useMemo(
    () =>
      subjectBrowse.level === 'items'
        ? assessmentsInTestClass(assessments, subjectBrowse.testName, subjectBrowse.classNumber)
        : [],
    [assessments, subjectBrowse],
  );

  const reportTestFolders = useMemo(
    () => listOmrTestFoldersFromReportGroups(reportGroups),
    [reportGroups],
  );
  const reportClassFolders = useMemo(
    () =>
      reportBrowse.level === 'classes' || reportBrowse.level === 'items'
        ? listOmrClassFoldersForReportTest(reportGroups, reportBrowse.testName)
        : [],
    [reportBrowse, reportGroups],
  );
  const reportClassGroups = useMemo(
    () =>
      reportBrowse.level === 'items'
        ? reportGroupsInTestClass(reportGroups, reportBrowse.testName, reportBrowse.classNumber)
        : [],
    [reportBrowse, reportGroups],
  );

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

  const loadReportGroups = useCallback(
    async (soft?: boolean) => {
      if (soft) setRefreshing(true);
      else setReportGroupsLoading(true);
      try {
        setReportGroups(await loadTestReportGroups());
      } catch {
        setReportGroups([]);
      } finally {
        setReportGroupsLoading(false);
        setRefreshing(false);
      }
    },
    [loadTestReportGroups],
  );

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (mode === 'report' && !selectedGroup) void loadReportGroups();
  }, [mode, selectedGroup, loadReportGroups]);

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

  const openReport = async (group: OmrTestReportGroup) => {
    setSelectedGroup(group);
    setReportLoading(true);
    try {
      setReport(await loadTestReport(group));
    } catch {
      setReport(null);
    } finally {
      setReportLoading(false);
    }
  };

  if (mode === 'report' && selectedGroup) {
    return (
      <ScreenChrome
        title={selectedGroup.name}
        subtitle={
          selectedGroup.testName
            ? `${selectedGroup.testName} · all schools`
            : 'Combined test report · all schools'
        }
        onBack={() => {
          setSelectedGroup(null);
          setReport(null);
        }}
        refreshing={refreshing}
        onRefresh={() => void openReport(selectedGroup)}
      >
        {reportLoading ? (
          <ActivityIndicator />
        ) : report ? (
          <TestReportTable report={report} />
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Couldn't load report</Text>
            <Text style={styles.emptySub}>Pull to refresh and try again.</Text>
          </View>
        )}
      </ScreenChrome>
    );
  }

  if (selected) {
    return (
      <ScreenChrome
        title={selected.name}
        subtitle="Results & ranks — all schools"
        onBack={() => {
          setSelected(null);
          setResults([]);
          setSelectingResults(false);
          setSelectedResultIds(new Set());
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
          <>
            {!selectingResults ? <Pressable
              onPress={() => {
                void (async () => {
                  setResultsDownloading(true);
                  try {
                    await downloadOmrResultsCsv(results, {
                      assessmentName: selected.name,
                      subjects: subjectsFromResults(
                        results,
                        selected.questions?.map((q) => q.subject || '').filter(Boolean) ||
                          (selected.subject ? [selected.subject] : []),
                      ),
                    });
                    Alert.alert('CSV ready', 'Use the share sheet to save the file to Downloads or Files.');
                  } catch (e) {
                    Alert.alert(
                      'Download failed',
                      e instanceof Error ? e.message : 'Could not save the CSV.',
                    );
                  } finally {
                    setResultsDownloading(false);
                  }
                })();
              }}
              disabled={resultsDownloading}
              style={styles.card}
            >
              <Text style={[styles.cardTitle, { textAlign: 'center' }]}>
                {resultsDownloading ? 'Saving…' : 'Download CSV (subject-wise)'}
              </Text>
            </Pressable> : null}
            {!selectingResults ? <Pressable
              onPress={() => {
                if (allowResultSelection) {
                  setSelectingResults(true);
                  setSelectedResultIds(new Set());
                  return;
                }
                Alert.alert(
                  'Empty all results?',
                  `This will permanently remove all ${results.length} result${results.length === 1 ? '' : 's'} for this assessment in your school.`,
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Empty',
                      style: 'destructive',
                      onPress: () => {
                        void (async () => {
                          setResultsClearing(true);
                          try {
                            await clearResults(selected.id);
                            setDetailSheet(null);
                            setResults([]);
                          } catch (e) {
                            Alert.alert(
                              'Could not empty results',
                              e instanceof Error ? e.message : 'Please try again.',
                            );
                          } finally {
                            setResultsClearing(false);
                          }
                        })();
                      },
                    },
                  ],
                );
              }}
              disabled={resultsClearing}
              style={styles.card}
            >
              <Text style={[styles.cardTitle, { color: colors.danger, textAlign: 'center' }]}>
                {resultsClearing ? 'Emptying…' : 'Empty results'}
              </Text>
            </Pressable> : null}
            {selectingResults ? (
              <View style={styles.card}>
                <View style={styles.row}>
                  <Pressable
                    onPress={() =>
                      setSelectedResultIds(
                        selectedResultIds.size === results.length
                          ? new Set()
                          : new Set(results.map((row) => row.id)),
                      )
                    }
                    style={{ flex: 1 }}
                  >
                    <Text style={[styles.cardTitle, { color: colors.accent }]}>
                      {selectedResultIds.size === results.length
                        ? 'Clear selection'
                        : 'Select All'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setSelectingResults(false);
                      setSelectedResultIds(new Set());
                    }}
                  >
                    <Text style={styles.cardMeta}>Cancel</Text>
                  </Pressable>
                </View>
                <Pressable
                  disabled={!selectedResultIds.size || resultsClearing}
                  onPress={() => {
                    const count = selectedResultIds.size;
                    Alert.alert(
                      'Delete selected results?',
                      `This will permanently remove ${count} selected result${count === 1 ? '' : 's'}.`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Delete',
                          style: 'destructive',
                          onPress: () => {
                            void (async () => {
                              setResultsClearing(true);
                              try {
                                const ids = [...selectedResultIds];
                                await clearResults(selected.id, ids);
                                setResults((prev) => prev.filter((row) => !selectedResultIds.has(row.id)));
                                setSelectedResultIds(new Set());
                                setSelectingResults(false);
                              } catch (e) {
                                Alert.alert(
                                  'Could not delete results',
                                  e instanceof Error ? e.message : 'Please try again.',
                                );
                              } finally {
                                setResultsClearing(false);
                              }
                            })();
                          },
                        },
                      ],
                    );
                  }}
                >
                  <Text
                    style={[
                      styles.cardTitle,
                      {
                        color: selectedResultIds.size ? colors.danger : colors.textMuted,
                        textAlign: 'center',
                      },
                    ]}
                  >
                    {resultsClearing
                      ? 'Deleting…'
                      : `Delete selected (${selectedResultIds.size})`}
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {results.map((r) => (
              <ResultCard
                key={r.id}
                row={r}
                selectionMode={selectingResults}
                selected={selectedResultIds.has(r.id)}
                onPress={() => {
                  if (!selectingResults) {
                    setDetailSheet(r);
                    return;
                  }
                  setSelectedResultIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(r.id)) next.delete(r.id);
                    else next.add(r.id);
                    return next;
                  });
                }}
              />
            ))}
          </>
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

  const listBack = () => {
    if (mode === 'subject') {
      if (subjectBrowse.level === 'items') {
        setSubjectBrowse({ level: 'classes', testName: subjectBrowse.testName });
        return;
      }
      if (subjectBrowse.level === 'classes') {
        setSubjectBrowse({ level: 'tests' });
        return;
      }
    } else {
      if (reportBrowse.level === 'items') {
        setReportBrowse({ level: 'classes', testName: reportBrowse.testName });
        return;
      }
      if (reportBrowse.level === 'classes') {
        setReportBrowse({ level: 'tests' });
        return;
      }
    }
    onBackToAccount();
  };

  const listSubtitle =
    mode === 'subject'
      ? subjectBrowse.level === 'items'
        ? `${subjectBrowse.testName} · ${classFolderLabel(subjectBrowse.classNumber)}`
        : subjectBrowse.level === 'classes'
          ? subjectBrowse.testName
          : 'Choose a test'
      : reportBrowse.level === 'items'
        ? `${reportBrowse.testName} · ${classFolderLabel(reportBrowse.classNumber)}`
        : reportBrowse.level === 'classes'
          ? reportBrowse.testName
          : 'Choose a test';

  return (
    <ScreenChrome
      title={title}
      subtitle={listSubtitle}
      onBack={listBack}
      refreshing={refreshing}
      onRefresh={() => (mode === 'subject' ? void load(true) : void loadReportGroups(true))}
    >
      <ModeToggle
        mode={mode}
        onChange={(next) => {
          setMode(next);
          setSubjectBrowse({ level: 'tests' });
          setReportBrowse({ level: 'tests' });
        }}
      />
      {mode === 'subject' ? (
        loading ? (
          <ActivityIndicator />
        ) : assessments.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No OMR assessments</Text>
            <Text style={styles.emptySub}>
              Super Admin must publish the paper (Confirm & Publish, not Save Draft). Your school must have that program licensed.
            </Text>
          </View>
        ) : subjectBrowse.level === 'tests' ? (
          subjectTestFolders.map((folder) => (
            <FolderPickCard
              key={folder.testName}
              title={folder.testName}
              subtitle={`${folder.classCount} class${folder.classCount === 1 ? '' : 'es'} · ${folder.itemCount} paper${folder.itemCount === 1 ? '' : 's'}`}
              onPress={() => setSubjectBrowse({ level: 'classes', testName: folder.testName })}
            />
          ))
        ) : subjectBrowse.level === 'classes' ? (
          subjectClassFolders.map((folder) => (
            <FolderPickCard
              key={folder.classNumber}
              title={classFolderLabel(folder.classNumber)}
              subtitle={`${folder.itemCount} paper${folder.itemCount === 1 ? '' : 's'}`}
              onPress={() =>
                setSubjectBrowse({
                  level: 'items',
                  testName: subjectBrowse.testName,
                  classNumber: folder.classNumber,
                })
              }
            />
          ))
        ) : (
          subjectClassAssessments.map((a) => (
            <AssessmentPickCard key={a.id} row={a} onPress={() => void openResults(a)} />
          ))
        )
      ) : reportGroupsLoading ? (
        <ActivityIndicator />
      ) : reportGroups.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No test reports yet</Text>
          <Text style={styles.emptySub}>
            Reports appear once subject papers sharing a Test Name are published and scanned.
          </Text>
        </View>
      ) : reportBrowse.level === 'tests' ? (
        reportTestFolders.map((folder) => (
          <FolderPickCard
            key={folder.testName}
            title={folder.testName}
            subtitle={`${folder.classCount} class${folder.classCount === 1 ? '' : 'es'} · ${folder.itemCount} report${folder.itemCount === 1 ? '' : 's'}`}
            onPress={() => setReportBrowse({ level: 'classes', testName: folder.testName })}
          />
        ))
      ) : reportBrowse.level === 'classes' ? (
        reportClassFolders.map((folder) => (
          <FolderPickCard
            key={folder.classNumber}
            title={classFolderLabel(folder.classNumber)}
            subtitle={`${folder.itemCount} report${folder.itemCount === 1 ? '' : 's'}`}
            onPress={() =>
              setReportBrowse({
                level: 'items',
                testName: reportBrowse.testName,
                classNumber: folder.classNumber,
              })
            }
          />
        ))
      ) : (
        reportClassGroups.map((g) => (
          <TestReportGroupCard key={g.key} row={g} onPress={() => void openReport(g)} />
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
      clearResults={adminClearOmrResults}
      loadTestReportGroups={adminListOmrTestReports}
      loadTestReport={adminGetOmrTestReport}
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
      clearResults={teacherClearOmrResults}
      allowResultSelection
      loadTestReportGroups={teacherListOmrTestReports}
      loadTestReport={teacherGetOmrTestReport}
    />
  );
}
