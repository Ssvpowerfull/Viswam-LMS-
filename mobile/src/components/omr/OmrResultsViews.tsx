import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  adminListOmrAssessments,
  adminListOmrResults,
  studentListOmrResults,
  teacherListOmrAssessments,
  teacherListOmrResults,
  type OmrAssessment,
  type OmrSheetResult,
} from '@/src/lib/omr-api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { layout } from '@/src/design-system/tokens/spacing';

function formatPct(n?: number) {
  if (n == null || Number.isNaN(n)) return '—';
  return `${Math.round(n * 10) / 10}%`;
}

function rankLine(r: OmrSheetResult) {
  const parts: string[] = [];
  if (r.rankSection != null) parts.push(`Sec #${r.rankSection}`);
  if (r.rankClass != null) parts.push(`Class #${r.rankClass}`);
  if (r.rankSchool != null) parts.push(`School #${r.rankSchool}`);
  return parts.join(' · ') || null;
}

function useOmrStyles() {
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

function ScreenChrome({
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

function ResultCard({ row }: { row: OmrSheetResult }) {
  const { styles } = useOmrStyles();
  const name =
    row.studentName ||
    (row.rollNumber ? `Roll ${row.rollNumber}` : null) ||
    row.assessment?.name ||
    'OMR result';
  const ranks = rankLine(row);
  return (
    <View style={styles.card}>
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
    </View>
  );
}

function AssessmentPickCard({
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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rows, setRows] = useState<OmrSheetResult[]>([]);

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
        rows.map((r) => <ResultCard key={r.id} row={r} />)
      )}
    </ScreenChrome>
  );
}

function AssessmentResultsHub({
  title,
  loadAssessments,
  loadResults,
}: {
  title: string;
  loadAssessments: () => Promise<OmrAssessment[]>;
  loadResults: (assessmentId: string) => Promise<OmrSheetResult[]>;
}) {
  const { styles } = useOmrStyles();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [assessments, setAssessments] = useState<OmrAssessment[]>([]);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [results, setResults] = useState<OmrSheetResult[]>([]);
  const [resultsLoading, setResultsLoading] = useState(false);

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
          results.map((r) => <ResultCard key={r.id} row={r} />)
        )}
      </ScreenChrome>
    );
  }

  return (
    <ScreenChrome
      title={title}
      subtitle="Choose an assessment"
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
      loadAssessments={adminListOmrAssessments}
      loadResults={adminListOmrResults}
    />
  );
}

export function TeacherOmrResultsScreen() {
  return (
    <AssessmentResultsHub
      title="OMR Results"
      loadAssessments={() => teacherListOmrAssessments()}
      loadResults={(id) => teacherListOmrResults(id)}
    />
  );
}
