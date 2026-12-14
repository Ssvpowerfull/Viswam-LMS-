import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { omrStudentLabel } from '@/src/lib/omr-api';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  BackHandler,
  Dimensions,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PinchGestureHandler, State, type PinchGestureHandlerStateChangeEvent } from 'react-native-gesture-handler';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  adminGetOmrTestReport,
  isCbaOmrProgramme,
  adminListOmrAssessments,
  adminListOmrResults,
  adminListOmrTestReports,
  studentListOmrAssessments,
  studentListOmrResults,
  teacherGetOmrTestReport,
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

function OmrImageZoomModal({
  image,
  onClose,
}: {
  image: { uri: string; label: string } | null;
  onClose: () => void;
}) {
  const { colors, styles } = useOmrStyles();
  const [scale, setScale] = useState(1);
  const pinchScale = useRef(new Animated.Value(1)).current;
  const viewport = Dimensions.get('window');
  const imageWidth = Math.max(1, viewport.width - 24) * scale;
  const imageHeight = Math.max(1, viewport.height - 150) * scale;

  useEffect(() => {
    if (image) {
      setScale(1);
      pinchScale.setValue(1);
    }
  }, [image, pinchScale]);

  const changeScale = (next: number) => {
    setScale(Math.min(5, Math.max(1, next)));
    pinchScale.setValue(1);
  };

  const onPinch = Animated.event([{ nativeEvent: { scale: pinchScale } }], {
    useNativeDriver: true,
  });

  const onPinchEnd = (event: PinchGestureHandlerStateChangeEvent) => {
    if (event.nativeEvent.oldState !== State.ACTIVE) return;
    changeScale(scale * event.nativeEvent.scale);
  };

  return (
    <Modal visible={!!image} animationType="fade" transparent onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.96)' }}>
        <View style={[styles.header, { borderBottomColor: 'rgba(255,255,255,0.18)' }]}>
          <Pressable style={styles.backBtn} onPress={onClose} accessibilityLabel="Close image viewer">
            <Ionicons name="close" size={24} color="#fff" />
          </Pressable>
          <Text style={[styles.title, { color: '#fff', flex: 1 }]}>{image?.label || 'OMR sheet'}</Text>
          <Text style={{ color: '#fff', fontWeight: '700' }}>{Math.round(scale * 100)}%</Text>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ minHeight: imageHeight }} maximumZoomScale={5}>
          <ScrollView horizontal contentContainerStyle={{ minWidth: imageWidth }}>
            <PinchGestureHandler onGestureEvent={onPinch} onHandlerStateChange={onPinchEnd}>
              <Animated.View style={{ width: imageWidth, height: imageHeight, transform: [{ scale: pinchScale }] }}>
                {image ? (
                  <Image source={{ uri: image.uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                ) : null}
              </Animated.View>
            </PinchGestureHandler>
          </ScrollView>
        </ScrollView>

        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 18, padding: 12 }}>
          <Pressable style={styles.backBtn} onPress={() => changeScale(scale - 0.5)} accessibilityLabel="Zoom out">
            <Ionicons name="remove" size={24} color="#fff" />
          </Pressable>
          <Pressable onPress={() => changeScale(1)}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>Reset</Text>
          </Pressable>
          <Pressable style={styles.backBtn} onPress={() => changeScale(scale + 0.5)} accessibilityLabel="Zoom in">
            <Ionicons name="add" size={24} color="#fff" />
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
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
  const [zoomImage, setZoomImage] = useState<{ uri: string; label: string } | null>(null);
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
            <Text style={styles.title}>{omrStudentLabel(sheet)}</Text>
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
                <Pressable
                  onPress={() => setZoomImage({ uri: fullImageUrl(sheet.imageUrl)!, label: 'Original OMR sheet' })}
                  accessibilityLabel="Open original OMR sheet with zoom"
                >
                  <Image
                    source={{ uri: fullImageUrl(sheet.imageUrl) }}
                    style={{ width: '100%', height: 280, borderRadius: 14, backgroundColor: colors.surface }}
                    resizeMode="contain"
                  />
                  <View style={{ position: 'absolute', right: 8, bottom: 8, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 16, padding: 6 }}>
                    <Ionicons name="expand-outline" size={18} color="#fff" />
                  </View>
                </Pressable>
              </View>
            ) : null}
            {fullImageUrl(sheet.correctedImageUrl) ? (
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={styles.cardMeta}>Corrected</Text>
                <Pressable
                  onPress={() => setZoomImage({ uri: fullImageUrl(sheet.correctedImageUrl)!, label: 'Corrected OMR sheet' })}
                  accessibilityLabel="Open corrected OMR sheet with zoom"
                >
                  <Image
                    source={{ uri: fullImageUrl(sheet.correctedImageUrl) }}
                    style={{ width: '100%', height: 280, borderRadius: 14, backgroundColor: colors.surface }}
                    resizeMode="contain"
                  />
                  <View style={{ position: 'absolute', right: 8, bottom: 8, backgroundColor: 'rgba(0,0,0,0.65)', borderRadius: 16, padding: 6 }}>
                    <Ionicons name="expand-outline" size={18} color="#fff" />
                  </View>
                </Pressable>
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
        <OmrImageZoomModal image={zoomImage} onClose={() => setZoomImage(null)} />
      </SafeAreaView>
    </Modal>
  );
}

function rankLine(r: OmrSheetResult) {
  const parts: string[] = [];
  if (r.rankSection != null) parts.push(`Sec #${r.rankSection}`);
  if (r.rankClass != null) parts.push(`Class #${r.rankClass}`);
  if (r.rankSchool != null) parts.push(`School #${r.rankSchool}`);
  parts.push(
    r.stateRankReleased === false && r.rankState == null ? 'State not released' : `State #${r.rankState ?? "—"}`,
    r.nationalRankReleased === false && r.rankNational == null ? 'National not released' : `National #${r.rankNational ?? "—"}`,
  );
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
        keyboardShouldPersistTaps="handled"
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
  const name = omrStudentLabel(row);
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
  const [papersError, setPapersError] = useState('');
  const [rowsError, setRowsError] = useState('');

  const load = useCallback(async (soft?: boolean) => {
    if (soft) setRefreshing(true);
    else setLoading(true);
    const [p, r] = await Promise.allSettled([studentListOmrAssessments(), studentListOmrResults()]);
    setPapers(p.status === 'fulfilled' ? p.value : []);
    setRows(r.status === 'fulfilled' ? r.value : []);
    setPapersError(p.status === 'rejected' ? loadErrorMessage(p.reason, 'OMR papers') : '');
    setRowsError(r.status === 'rejected' ? loadErrorMessage(r.reason, 'your OMR results') : '');
    setLoading(false);
    setRefreshing(false);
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
          {papersError ? (
            <LoadErrorView message={papersError} onRetry={() => void load()} />
          ) : papers.length === 0 ? (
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
              {rowsError ? (
                <LoadErrorView message={rowsError} onRetry={() => void load()} />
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
              row.stream || null,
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
  sectionCell: { width: 64 },
  headerText: { fontWeight: '800' },
  schoolCell: { width: 140 },
});

function RollNumberSearch({
  value,
  onChange,
  matched,
  total,
}: {
  value: string;
  onChange: (value: string) => void;
  matched: number;
  total: number;
}) {
  const { colors, styles } = useOmrStyles();
  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', paddingVertical: 0 }]}>
        <Ionicons name="search-outline" size={20} color={colors.textMuted} />
        <TextInput
          accessibilityLabel="Search by roll number"
          placeholder="Search by roll number"
          placeholderTextColor={colors.textMuted}
          value={value}
          onChangeText={onChange}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={{ flex: 1, minWidth: 0, minHeight: 48, color: colors.text, fontSize: 15 }}
        />
        {value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear roll number search"
            onPress={() => onChange('')}
            style={{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            <Ionicons name="close-circle" size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      <Text accessibilityLiveRegion="polite" style={styles.cardMeta}>
        {matched === 0
          ? 'No matching roll number. Try another roll number or clear the search.'
          : `Showing ${matched} of ${total} results`}
      </Text>
    </View>
  );
}

/** Combined subject-by-subject table for one Test Name + Program, matching
 * the paper test-tracking sheet — Roll No, one column per subject, Total,
 * %, Rank — plus a CSV export of the same layout. */
function TestReportTable({ report, rows }: { report: OmrTestReport; rows: OmrTestReport['rows'] }) {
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
          {downloading ? 'Saving…' : report.resultFormat === 'responses' ? 'Download response sheet' : 'Download CSV'}
        </Text>
      </Pressable>

      {report.rows.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No results yet</Text>
          <Text style={styles.emptySub}>No scanned sheets found for this test.</Text>
        </View>
      ) : rows.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator keyboardShouldPersistTaps="handled">
          <View>
            <View style={[reportTableStyles.row, reportTableStyles.headerRow, { borderColor: colors.border }]}>
              <Text
                style={[reportTableStyles.cell, reportTableStyles.rollCell, reportTableStyles.headerText, { color: colors.text }]}
              >
                Roll No / Student
              </Text>
              <Text
                style={[reportTableStyles.cell, reportTableStyles.sectionCell, reportTableStyles.headerText, { color: colors.text }]}
              >
                Section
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
              <Text style={[reportTableStyles.cell, reportTableStyles.headerText, { color: colors.text }]}>School / State / National</Text>
            </View>
            {rows.map((row, idx) => (
              <View
                key={`${row.schoolName || ''}-${row.section || ''}-${row.rollNumber || idx}`}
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
                  style={[reportTableStyles.cell, reportTableStyles.sectionCell, { color: colors.textMuted }]}
                >
                  {row.section || '—'}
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
                <Text style={[reportTableStyles.cell, { color: colors.accent, fontWeight: '700' }]}>
                  {row.rankSchool ?? "—"} / {row.stateRankReleased === false && row.rankState == null ? "Not released" : (row.rankState ?? "—")} / {row.nationalRankReleased === false && row.rankNational == null ? "Not released" : (row.rankNational ?? "—")}
                </Text>
              </View>
            ))}
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}

function AssessmentResultsHub({
  title,
  loadAssessments,
  loadResults,
  accountHref,
  loadTestReportGroups,
  loadTestReport,
  resultsSubtitle = 'Results & ranks — your school',
  reportSubtitle = 'Combined test report · your school',
}: {
  title: string;
  loadAssessments: () => Promise<OmrAssessment[]>;
  loadResults: (assessmentId: string) => Promise<OmrSheetResult[]>;
  accountHref: string;
  loadTestReportGroups: () => Promise<OmrTestReportGroup[]>;
  loadTestReport: (
    group: Pick<OmrTestReportGroup, 'key' | 'testName' | 'program' | 'classNumber' | 'stream'>,
  ) => Promise<OmrTestReport>;
  resultsSubtitle?: string;
  reportSubtitle?: string;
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

  const [reportGroups, setReportGroups] = useState<OmrTestReportGroup[]>([]);
  const [reportGroupsLoading, setReportGroupsLoading] = useState(true);
  const [selectedGroup, setSelectedGroup] = useState<OmrTestReportGroup | null>(null);
  const [report, setReport] = useState<OmrTestReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [subjectBrowse, setSubjectBrowse] = useState<OmrBrowseLevel>({ level: 'tests' });
  const [reportBrowse, setReportBrowse] = useState<OmrBrowseLevel>({ level: 'tests' });
  const [rollSearch, setRollSearch] = useState('');
  const rollQuery = rollSearch.trim().toLowerCase();
  const filteredResults = useMemo(
    () => rollQuery ? results.filter((row) => (row.rollNumber ?? '').toLowerCase().includes(rollQuery)) : results,
    [results, rollQuery],
  );
  const filteredReportRows = useMemo(
    () => {
      const rows = report?.rows ?? [];
      return rollQuery ? rows.filter((row) => (row.rollNumber ?? '').toLowerCase().includes(rollQuery)) : rows;
    },
    [report, rollQuery],
  );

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

  const [assessmentsError, setAssessmentsError] = useState('');
  const [reportGroupsError, setReportGroupsError] = useState('');
  const [resultsError, setResultsError] = useState('');
  const load = useCallback(
    async (soft?: boolean) => {
      if (soft) setRefreshing(true);
      else setLoading(true);
      setAssessmentsError('');
      try {
        setAssessments(await loadAssessments());
      } catch (err) {
        setAssessments([]);
        setAssessmentsError(loadErrorMessage(err, 'OMR assessments'));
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
      setReportGroupsError('');
      try {
        setReportGroups(await loadTestReportGroups());
      } catch (err) {
        setReportGroups([]);
        setReportGroupsError(loadErrorMessage(err, 'test reports'));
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
    if (row.id !== selected?.id) setRollSearch('');
    setSelected(row);
    setResultsLoading(true);
    setResultsError('');
    try {
      setResults(await loadResults(row.id));
    } catch (e) {
      setResults([]);
      setResultsError(loadErrorMessage(e, 'results'));
    } finally {
      setResultsLoading(false);
    }
  };

  const openReport = async (group: OmrTestReportGroup) => {
    if (group.key !== selectedGroup?.key) setRollSearch('');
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
            ? `${selectedGroup.testName} · your school`
            : reportSubtitle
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
          <>
            {report.rows.length > 0 && (
              <RollNumberSearch value={rollSearch} onChange={setRollSearch} matched={filteredReportRows.length} total={report.rows.length} />
            )}
            <TestReportTable report={report} rows={filteredReportRows} />
          </>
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
        subtitle={resultsSubtitle}
        onBack={() => {
          setSelected(null);
          setResults([]);
        }}
        refreshing={refreshing}
        onRefresh={() => void openResults(selected)}
      >
        {resultsLoading ? (
          <ActivityIndicator />
        ) : resultsError ? (
          <LoadErrorView message={resultsError} onRetry={() => void openResults(selected)} />
        ) : results.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No sheets yet</Text>
            <Text style={styles.emptySub}>Teachers have not submitted scanned sheets for this assessment.</Text>
          </View>
        ) : (
          <>
            <Pressable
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
                      resultFormat: isCbaOmrProgramme(selected.productCode, selected.productName)
                        ? 'responses'
                        : 'marks',
                      questionCount: selected.totalQuestions,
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
                {resultsDownloading
                  ? 'Saving…'
                  : isCbaOmrProgramme(selected.productCode, selected.productName)
                    ? 'Download response sheet'
                    : 'Download CSV (subject-wise)'}
              </Text>
            </Pressable>
            <RollNumberSearch value={rollSearch} onChange={setRollSearch} matched={filteredResults.length} total={results.length} />
            {filteredResults.map((r) => (
              <ResultCard
                key={r.id}
                row={r}
                onPress={() => setDetailSheet(r)}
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
        ) : assessmentsError ? (
          <LoadErrorView message={assessmentsError} onRetry={() => void load()} />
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
      ) : reportGroupsError ? (
        <LoadErrorView message={reportGroupsError} onRetry={() => void loadReportGroups()} />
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
      loadTestReportGroups={teacherListOmrTestReports}
      loadTestReport={teacherGetOmrTestReport}
    />
  );
}
