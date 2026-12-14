import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { omrStudentLabel } from '@/src/lib/omr-api';
import { OmrSchoolRanks } from './OmrSchoolRanks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  adminGetOmrLeaderboard,
  adminGetOmrSchoolSummary,
  adminListOmrAssessments,
  studentGetOmrLeaderboard,
  studentListOmrResults,
  teacherGetOmrLeaderboard,
  teacherListOmrAssessments,
  type OmrAssessment,
  type OmrLeaderboard,
  type OmrLeaderboardEntry,
  type OmrLeaderboardSection,
  type OmrSchoolSummary,
} from '@/src/lib/omr-api';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import {
  AssessmentPickCard,
  FolderPickCard,
  ScreenChrome,
  formatPct,
  useOmrAccountBack,
  useOmrStyles,
} from './OmrResultsViews';
import {
  assessmentsInTestClass,
  classFolderLabel,
  listOmrClassFoldersForTest,
  listOmrTestFoldersFromAssessments,
  type OmrBrowseLevel,
} from '@/src/lib/omr-browse-folders';
import { downloadOmrLeaderboardCsv } from '@/src/lib/omr-results-csv';

function medalFor(rank: number): string | null {
  if (rank === 1) return '🥇';
  if (rank === 2) return '🥈';
  if (rank === 3) return '🥉';
  return null;
}

function nameOf(entry: Pick<OmrLeaderboardEntry, 'studentName' | 'rollNumber'>): string {
  return omrStudentLabel(entry);
}

function schoolOf(entry: Pick<OmrLeaderboardEntry, 'schoolName'>, fallback?: string | null) {
  return String(entry.schoolName || fallback || '').trim() || null;
}

function useLeaderboardStyles() {
  const { colors, isDark } = useAppAppearance();
  return useMemo(
    () =>
      StyleSheet.create({
        topperCard: {
          alignItems: 'center',
          gap: 4,
          borderColor: '#D4A017',
          backgroundColor: isDark ? 'rgba(212,160,23,0.12)' : 'rgba(212,160,23,0.08)',
        },
        topperLabel: { fontSize: 12, fontWeight: '800', color: '#D4A017', letterSpacing: 0.5 },
        topperName: { fontSize: 18, fontWeight: '800', color: colors.text },
        topperScore: { fontSize: 14, fontWeight: '800', color: colors.accent, marginTop: 2 },
        row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
        meRow: { borderColor: colors.accent, borderWidth: 1.5 },
        rankBadge: {
          width: 40,
          height: 40,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : colors.bg,
        },
        rankBadgeText: { fontSize: 14, fontWeight: '800', color: colors.text },
        tab: {
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 999,
          borderWidth: 1,
        },
        tabText: { fontWeight: '700', fontSize: 12 },
      }),
    [colors, isDark],
  );
}

function TopperCard({
  topper,
  schoolFallback,
}: {
  topper: OmrLeaderboardEntry | null;
  schoolFallback?: string | null;
}) {
  const { styles: base } = useOmrStyles();
  const styles = useLeaderboardStyles();
  if (!topper) return null;
  const school = schoolOf(topper, schoolFallback);
  return (
    <View style={[base.card, styles.topperCard]}>
      <Text style={styles.topperLabel}>TOPPER</Text>
      <Text style={styles.topperName}>{nameOf(topper)}</Text>
      <Text style={base.cardMeta}>
        {[
          school,
          topper.classNumber ? `Class ${topper.classNumber}` : null,
          topper.section ? `Sec ${topper.section}` : null,
        ]
          .filter(Boolean)
          .join(' · ') || '—'}
      </Text>
      <Text style={styles.topperScore}>
        {topper.marksObtained}/{topper.totalMarks} · {formatPct(topper.percentage)}
      </Text>
    </View>
  );
}

function LeaderboardRow({
  entry,
  schoolFallback,
}: {
  entry: OmrLeaderboardEntry;
  schoolFallback?: string | null;
}) {
  const { colors, styles: base } = useOmrStyles();
  const styles = useLeaderboardStyles();
  const medal = medalFor(entry.rank);
  return (
    <View style={[base.card, styles.row, entry.isMe ? styles.meRow : null]}>
      <View style={styles.rankBadge}>
        <Text style={styles.rankBadgeText}>{medal || `#${entry.rank}`}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={base.cardTitle}>
          {nameOf(entry)}
          {entry.isMe ? ' (You)' : ''}
        </Text>
        <Text style={base.cardMeta}>
          {[
            schoolOf(entry, schoolFallback),
            entry.classNumber ? `Class ${entry.classNumber}` : null,
            entry.section ? `Sec ${entry.section}` : null,
            entry.stateRankReleased === false && entry.rankState == null
              ? 'State rank not released'
              : `State #${entry.rankState ?? '—'} (${entry.state || 'State not set'})`,
            entry.nationalRankReleased === false && entry.rankNational == null
              ? 'National rank not released'
              : `National #${entry.rankNational ?? '—'}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text style={base.score}>{formatPct(entry.percentage)}</Text>
        <Text style={base.cardMeta}>
          {entry.marksObtained}/{entry.totalMarks}
        </Text>
      </View>
    </View>
  );
}

function LeaderboardSectionBody({
  section,
  schoolFallback,
}: {
  section: OmrLeaderboardSection;
  schoolFallback?: string | null;
}) {
  const { styles: base } = useOmrStyles();
  if (!section.entries.length) {
    return (
      <View style={base.empty}>
        <Text style={base.emptyTitle}>No results yet</Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <TopperCard topper={section.topper} schoolFallback={schoolFallback} />
      {section.entries.map((e) => (
        <LeaderboardRow key={e.sheetId} entry={e} schoolFallback={schoolFallback} />
      ))}
    </View>
  );
}

function SubjectTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: string[];
  active: number;
  onChange: (i: number) => void;
}) {
  const { colors } = useOmrStyles();
  const styles = useLeaderboardStyles();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingBottom: 4 }}
    >
      {tabs.map((t, i) => (
        <Pressable
          key={`${t}-${i}`}
          onPress={() => onChange(i)}
          style={[
            styles.tab,
            {
              backgroundColor: active === i ? colors.accent : colors.surface,
              borderColor: active === i ? colors.accent : colors.border,
            },
          ]}
        >
          <Text style={[styles.tabText, { color: active === i ? '#fff' : colors.text }]}>{t}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

function LeaderboardBody({ leaderboard }: { leaderboard: OmrLeaderboard }) {
  const bySubject = leaderboard.bySubject ?? [];
  const overall = leaderboard.overall ?? { topper: null, entries: [] };
  const tabs = useMemo(() => ['Overall', ...bySubject.map((s) => s.subject)], [bySubject]);
  const [tab, setTab] = useState(0);
  const section = tab === 0 ? overall : bySubject[tab - 1] ?? overall;
  return (
    <View style={{ gap: 12 }}>
      {tabs.length > 1 ? <SubjectTabs tabs={tabs} active={tab} onChange={setTab} /> : null}
      <LeaderboardSectionBody section={section} schoolFallback={leaderboard.schoolName} />
      <OmrSchoolRanks schools={leaderboard.schools} />
    </View>
  );
}

function LeaderboardHub({
  title,
  accountHref,
  loadAssessments,
  loadLeaderboard,
  canDownloadCsv = false,
}: {
  title: string;
  accountHref: string;
  loadAssessments: () => Promise<OmrAssessment[]>;
  loadLeaderboard: (assessmentId: string) => Promise<OmrLeaderboard>;
  canDownloadCsv?: boolean;
}) {
  const { styles, colors } = useOmrStyles();
  const onBackToAccount = useOmrAccountBack(accountHref);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [assessments, setAssessments] = useState<OmrAssessment[]>([]);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [leaderboard, setLeaderboard] = useState<OmrLeaderboard | null>(null);
  const [boardLoading, setBoardLoading] = useState(false);
  const [csvDownloading, setCsvDownloading] = useState(false);
  const [browse, setBrowse] = useState<OmrBrowseLevel>({ level: 'tests' });

  const testFolders = useMemo(() => listOmrTestFoldersFromAssessments(assessments), [assessments]);
  const classFolders = useMemo(
    () =>
      browse.level === 'classes' || browse.level === 'items'
        ? listOmrClassFoldersForTest(assessments, browse.testName)
        : [],
    [assessments, browse],
  );
  const classAssessments = useMemo(
    () =>
      browse.level === 'items'
        ? assessmentsInTestClass(assessments, browse.testName, browse.classNumber)
        : [],
    [assessments, browse],
  );

  const [loadError, setLoadError] = useState('');
  const load = useCallback(
    async (soft?: boolean) => {
      if (soft) setRefreshing(true);
      else setLoading(true);
      setLoadError('');
      try {
        setAssessments(await loadAssessments());
      } catch (err) {
        setAssessments([]);
        setLoadError(loadErrorMessage(err, 'OMR assessments'));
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

  const openLeaderboard = async (row: OmrAssessment) => {
    setSelected(row);
    setBoardLoading(true);
    try {
      setLeaderboard(await loadLeaderboard(row.id));
    } catch {
      setLeaderboard(null);
    } finally {
      setBoardLoading(false);
    }
  };

  if (selected) {
    return (
      <ScreenChrome
        title={selected.name}
        subtitle={leaderboard?.schoolName ? `Leaderboard · ${leaderboard.schoolName}` : 'Leaderboard'}
        onBack={() => {
          setSelected(null);
          setLeaderboard(null);
        }}
        refreshing={refreshing}
        onRefresh={() => void openLeaderboard(selected)}
      >
        {boardLoading ? (
          <ActivityIndicator />
        ) : leaderboard ? (
          <View style={{ gap: 10 }}>
            {canDownloadCsv ? (
              <Pressable
                onPress={() => {
                  void (async () => {
                    setCsvDownloading(true);
                    try {
                      await downloadOmrLeaderboardCsv(leaderboard);
                      Alert.alert('CSV ready', 'Use the share sheet to save the file to Downloads or Files.');
                    } catch (e) {
                      Alert.alert('Download failed', e instanceof Error ? e.message : 'Could not save the CSV.');
                    } finally {
                      setCsvDownloading(false);
                    }
                  })();
                }}
                disabled={csvDownloading}
                style={({ pressed }) => [
                  styles.card,
                  {
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    opacity: csvDownloading ? 0.6 : pressed ? 0.88 : 1,
                  },
                ]}
              >
                <Ionicons name="download-outline" size={18} color={colors.accent} />
                <Text style={[styles.cardTitle, { color: colors.accent }]}>
                  {csvDownloading ? 'Saving…' : 'Download CSV'}
                </Text>
              </Pressable>
            ) : null}
            <LeaderboardBody leaderboard={leaderboard} />
          </View>
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No results yet</Text>
            <Text style={styles.emptySub}>Scanned sheets for this assessment haven&apos;t been graded yet.</Text>
          </View>
        )}
      </ScreenChrome>
    );
  }

  return (
    <ScreenChrome
      title={title}
      subtitle={
        browse.level === 'items'
          ? `${browse.testName} · ${classFolderLabel(browse.classNumber)}`
          : browse.level === 'classes'
            ? browse.testName
            : 'Choose a test'
      }
      onBack={() => {
        if (browse.level === 'items') {
          setBrowse({ level: 'classes', testName: browse.testName });
          return;
        }
        if (browse.level === 'classes') {
          setBrowse({ level: 'tests' });
          return;
        }
        onBackToAccount();
      }}
      refreshing={refreshing}
      onRefresh={() => void load(true)}
    >
      {loading ? (
        <ActivityIndicator />
      ) : loadError ? (
        <LoadErrorView message={loadError} onRetry={() => void load()} />
      ) : assessments.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No OMR assessments</Text>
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
        classAssessments.map((a) => (
          <AssessmentPickCard key={a.id} row={a} onPress={() => void openLeaderboard(a)} />
        ))
      )}
    </ScreenChrome>
  );
}

export function AdminOmrLeaderboardScreen() {
  return (
    <LeaderboardHub
      title="Leaderboard"
      accountHref="/admin/profile"
      loadAssessments={adminListOmrAssessments}
      loadLeaderboard={(id) => adminGetOmrLeaderboard(id)}
      canDownloadCsv
    />
  );
}

export function TeacherOmrLeaderboardScreen() {
  return (
    <LeaderboardHub
      title="Leaderboard"
      accountHref="/teacher/profile"
      loadAssessments={() => teacherListOmrAssessments()}
      loadLeaderboard={(id) => teacherGetOmrLeaderboard(id)}
      canDownloadCsv
    />
  );
}

/** Students can only see leaderboards for assessments they have a result on
 * (enforced server-side too), so the assessment picker is derived from their
 * own results list rather than a separate assessments endpoint. */
export function StudentOmrLeaderboardScreen() {
  const { styles } = useOmrStyles();
  const onBack = useOmrAccountBack('/student/profile');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [assessments, setAssessments] = useState<OmrAssessment[]>([]);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [leaderboard, setLeaderboard] = useState<OmrLeaderboard | null>(null);
  const [boardLoading, setBoardLoading] = useState(false);
  const [browse, setBrowse] = useState<OmrBrowseLevel>({ level: 'tests' });

  const testFolders = useMemo(() => listOmrTestFoldersFromAssessments(assessments), [assessments]);
  const classFolders = useMemo(
    () =>
      browse.level === 'classes' || browse.level === 'items'
        ? listOmrClassFoldersForTest(assessments, browse.testName)
        : [],
    [assessments, browse],
  );
  const classAssessments = useMemo(
    () =>
      browse.level === 'items'
        ? assessmentsInTestClass(assessments, browse.testName, browse.classNumber)
        : [],
    [assessments, browse],
  );

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async (soft?: boolean) => {
    if (soft) setRefreshing(true);
    else setLoading(true);
    setLoadError('');
    try {
      const rows = await studentListOmrResults();
      const byId = new Map<string, OmrAssessment>();
      for (const r of rows) {
        if (r.assessment && r.assessmentId && !byId.has(r.assessmentId)) {
          byId.set(r.assessmentId, {
            id: r.assessmentId,
            name: r.assessment.name || 'Assessment',
            productCode: r.assessment.productCode || '',
            classNumber: r.assessment.classNumber || '',
            subject: r.assessment.subject || '',
            testName: r.assessment.testName,
            totalQuestions: r.assessment.questions?.length || 0,
            totalMarks: r.assessment.totalMarks || 0,
            questions: r.assessment.questions || [],
            status: 'published',
          });
        }
      }
      setAssessments([...byId.values()]);
    } catch (err) {
      setAssessments([]);
      setLoadError(loadErrorMessage(err, 'your OMR results'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const openLeaderboard = async (row: OmrAssessment) => {
    setSelected(row);
    setBoardLoading(true);
    try {
      setLeaderboard(await studentGetOmrLeaderboard(row.id));
    } catch {
      setLeaderboard(null);
    } finally {
      setBoardLoading(false);
    }
  };

  if (selected) {
    return (
      <ScreenChrome
        title={selected.name}
        subtitle={leaderboard?.schoolName ? `Leaderboard · ${leaderboard.schoolName}` : 'Leaderboard'}
        onBack={() => {
          setSelected(null);
          setLeaderboard(null);
        }}
      >
        {boardLoading ? (
          <ActivityIndicator />
        ) : leaderboard ? (
          <LeaderboardBody leaderboard={leaderboard} />
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>Not available</Text>
          </View>
        )}
      </ScreenChrome>
    );
  }

  return (
    <ScreenChrome
      title="Leaderboard"
      subtitle={
        browse.level === 'items'
          ? `${browse.testName} · ${classFolderLabel(browse.classNumber)}`
          : browse.level === 'classes'
            ? browse.testName
            : 'Choose a test'
      }
      onBack={() => {
        if (browse.level === 'items') {
          setBrowse({ level: 'classes', testName: browse.testName });
          return;
        }
        if (browse.level === 'classes') {
          setBrowse({ level: 'tests' });
          return;
        }
        onBack();
      }}
      refreshing={refreshing}
      onRefresh={() => void load(true)}
    >
      {loading ? (
        <ActivityIndicator />
      ) : loadError ? (
        <LoadErrorView message={loadError} onRetry={() => void load()} />
      ) : assessments.length === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No results yet</Text>
          <Text style={styles.emptySub}>
            Once your teacher scans and submits results, leaderboards will appear here.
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
        classAssessments.map((a) => (
          <AssessmentPickCard key={a.id} row={a} onPress={() => void openLeaderboard(a)} />
        ))
      )}
    </ScreenChrome>
  );
}

/** School-wide results summary for the admin: average performance and
 * per-assessment topper across every OMR assessment published to their
 * school, not scoped to a single paper. */
export function AdminSchoolResultsScreen() {
  const { styles } = useOmrStyles();
  const onBack = useOmrAccountBack('/admin/profile');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [summary, setSummary] = useState<OmrSchoolSummary | null>(null);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async (soft?: boolean) => {
    if (soft) setRefreshing(true);
    else setLoading(true);
    setLoadError('');
    try {
      setSummary(await adminGetOmrSchoolSummary());
    } catch (err) {
      setSummary(null);
      setLoadError(loadErrorMessage(err, 'school results'));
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
      title="School Results"
      subtitle="Overall performance across all assessments"
      onBack={onBack}
      refreshing={refreshing}
      onRefresh={() => void load(true)}
    >
      {loading ? (
        <ActivityIndicator />
      ) : loadError ? (
        <LoadErrorView message={loadError} onRetry={() => void load()} />
      ) : !summary || summary.totalAssessments === 0 ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>No results yet</Text>
          <Text style={styles.emptySub}>
            Once assessments are scanned and graded, your school&apos;s overall results will appear here.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Overview</Text>
            <Text style={styles.cardMeta}>
              {summary.totalAssessments} assessment{summary.totalAssessments === 1 ? '' : 's'} ·{' '}
              {summary.totalSheets} sheet{summary.totalSheets === 1 ? '' : 's'} scanned
            </Text>
            <Text style={styles.score}>{formatPct(summary.overallAveragePercentage)} average</Text>
          </View>
          {summary.assessments.map((a) => (
            <View key={a.assessmentId} style={styles.card}>
              <Text style={styles.cardTitle}>{a.name}</Text>
              <Text style={styles.cardMeta}>
                {[
                  a.subject,
                  a.classNumber ? `Class ${a.classNumber}` : null,
                  `${a.sheetsCount} sheet${a.sheetsCount === 1 ? '' : 's'}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Text style={styles.cardMeta}>Average: {formatPct(a.averagePercentage)}</Text>
              {a.topper ? (
                <Text style={styles.cardMeta}>Topper: {nameOf(a.topper)} · {formatPct(a.topper.percentage)}</Text>
              ) : null}
            </View>
          ))}
        </View>
      )}
    </ScreenChrome>
  );
}
