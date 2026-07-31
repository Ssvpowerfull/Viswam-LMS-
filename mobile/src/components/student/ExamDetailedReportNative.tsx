import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import type { ExamAdvancedAnalytics, ExamRanking, ExamResult } from '@/src/lib/exam-api';
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

type Props = {
  examTitle: string;
  result: ExamResult;
  analytics: ExamAdvancedAnalytics;
  ranking?: ExamRanking | null;
  onBack: () => void;
  onReview?: () => void;
};

const SUBJECT_LABEL: Record<string, string> = {
  maths: 'Maths',
  physics: 'Physics',
  chemistry: 'Chemistry',
  biology: 'Biology',
};

function labelSubject(s: string) {
  return SUBJECT_LABEL[s.toLowerCase()] || s;
}

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function riskBg(level?: string) {
  if (level === 'High') return '#fee2e2';
  if (level === 'Medium') return '#fef3c7';
  return '#d1fae5';
}

function riskText(level?: string) {
  if (level === 'High') return '#991b1b';
  if (level === 'Medium') return '#92400e';
  return '#065f46';
}

export function ExamDetailedReportNative({
  examTitle,
  result,
  analytics,
  ranking,
  onBack,
  onReview,
}: Props) {
  const { colors: c } = useAppAppearance();
  const pct = Math.round(result.percentage || 0);
  const pass = pct >= 40;
  const rec = analytics.recommendation;
  const subjects = analytics.visuals?.subjectPerformanceBars || [];
  const chapters = (analytics.chapterWeakness || []).slice(0, 8);
  const concepts = analytics.conceptVsApplication || [];
  const observations = analytics.aiObservations || [];
  const outcomePie = analytics.visuals?.outcomePie || [
    { name: 'Correct', value: result.correctAnswers },
    { name: 'Wrong', value: result.wrongAnswers },
    { name: 'Skipped', value: result.unattempted },
  ];
  const totalOutcome = outcomePie.reduce((s, o) => s + (Number(o.value) || 0), 0) || 1;
  const difficulties = (analytics.difficultyTimeIntelligence || []).filter((d) => d.totalQuestions);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top', 'bottom']}>
      <View style={[styles.header, { borderBottomColor: c.border, backgroundColor: c.surface }]}>
        <Pressable onPress={onBack} hitSlop={12}>
          <Ionicons name="arrow-back" size={22} color={c.primary} />
        </Pressable>
        <View style={{ flex: 1, marginHorizontal: 8 }}>
          <Text style={styles.headerKicker}>Exam report</Text>
          <Text style={[styles.headerTitle, { color: c.primary }]} numberOfLines={1}>
            {examTitle}
          </Text>
        </View>
        <View style={{ width: 22 }} />
      </View>

      <ScrollView contentContainerStyle={styles.pad}>
        <LinearGradient
          colors={pass ? ['#10b981', '#0d9488', '#0891b2'] : ['#f97316', '#e11d48', '#dc2626']}
          style={styles.hero}
        >
          <View style={styles.heroTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.heroLabel}>Overall score</Text>
              <Text style={styles.heroScore}>{pct}%</Text>
              <Text style={styles.heroMeta}>
                {result.obtainedMarks}/{result.totalMarks} marks · Attempt {result.attemptNumber ?? 1}
              </Text>
            </View>
            {rec?.riskLevel ? (
              <View style={[styles.riskBadge, { backgroundColor: riskBg(rec.riskLevel) }]}>
                <Text style={[styles.riskText, { color: riskText(rec.riskLevel) }]}>{rec.riskLevel}</Text>
              </View>
            ) : null}
          </View>
          {rec?.strategy ? <Text style={styles.heroStrategy}>{rec.strategy}</Text> : null}
        </LinearGradient>

        <View style={styles.statGrid}>
          <StatBox label="Correct" value={String(result.correctAnswers)} tone="green" />
          <StatBox label="Wrong" value={String(result.wrongAnswers)} tone="red" />
          <StatBox label="Skipped" value={String(result.unattempted)} tone="gray" />
          <StatBox label="Time" value={formatDuration(result.timeTaken)} tone="blue" />
        </View>

        {ranking ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <View style={styles.rankRow}>
              <View style={styles.rankIcon}>
                <Ionicons name="trophy" size={24} color="#d97706" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { color: c.primary }]}>Class ranking</Text>
                <Text style={[styles.rankValue, { color: c.primary }]}>
                  #{ranking.rank}
                  <Text style={[styles.rankTotal, { color: c.textMuted }]}> / {ranking.totalStudents}</Text>
                </Text>
                <Text style={[styles.cardMeta, { color: c.textMuted }]}>{ranking.percentile}th percentile</Text>
              </View>
            </View>
          </View>
        ) : null}

        <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text style={[styles.sectionTitle, { color: c.primary }]}>Answer distribution</Text>
          {outcomePie.map((slice) => {
            const val = Number(slice.value) || 0;
            const barPct = Math.round((val / totalOutcome) * 100);
            const barColor =
              slice.name === 'Correct' ? '#10b981' : slice.name === 'Wrong' ? '#ef4444' : '#94a3b8';
            return (
              <View key={slice.name} style={styles.barRow}>
                <View style={styles.barHeader}>
                  <Text style={[styles.barLabel, { color: c.text }]}>{slice.name}</Text>
                  <Text style={[styles.barValue, { color: c.textMuted }]}>
                    {val} ({barPct}%)
                  </Text>
                </View>
                <View style={[styles.barTrack, { backgroundColor: c.chipBg }]}>
                  <View style={[styles.barFill, { width: `${barPct}%`, backgroundColor: barColor }]} />
                </View>
              </View>
            );
          })}
        </View>

        {(subjects.length > 0 || result.subjectWiseScore) && (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.primary }]}>Subject-wise performance</Text>
            {subjects.length > 0
              ? subjects.map((row) => (
                  <SubjectBar
                    key={row.subject}
                    label={labelSubject(row.subject)}
                    pct={Math.round(row.accuracy)}
                    meta={`~${Math.round(row.avgTime)}s per Q`}
                  />
                ))
              : result.subjectWiseScore
                ? Object.entries(result.subjectWiseScore).map(([sub, sc]) => {
                    const subPct = sc.total > 0 ? Math.round((sc.correct / sc.total) * 100) : 0;
                    return (
                      <SubjectBar
                        key={sub}
                        label={sub}
                        pct={subPct}
                        meta={`${sc.correct}/${sc.total} · ${sc.marks} marks`}
                      />
                    );
                  })
                : null}
          </View>
        )}

        {concepts.length > 0 ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.primary }]}>Concept vs application</Text>
            <View style={styles.conceptGrid}>
              {concepts.map((row) => (
                <View
                  key={row.type}
                  style={[styles.conceptBox, { backgroundColor: c.chipBg, borderColor: c.border }]}
                >
                  <Text style={[styles.conceptType, { color: c.textMuted }]}>{row.type}</Text>
                  <Text style={[styles.conceptPct, { color: c.primary }]}>{Math.round(row.accuracy)}%</Text>
                  <Text style={[styles.conceptMeta, { color: c.textMuted }]}>
                    {row.correct}✓ · {row.wrong}✗ · {row.notAnswered} skipped
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {difficulties.length > 0 ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.primary }]}>Difficulty breakdown</Text>
            {difficulties.map((d) => {
              const correct = d.correctAnswered?.count ?? 0;
              const wrong = d.wrongAnswered?.count ?? 0;
              const total = d.totalQuestions || correct + wrong || 1;
              const acc = Math.round((correct / total) * 100);
              return (
                <View key={d.difficulty} style={[styles.diffRow, { backgroundColor: c.chipBg }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.diffTitle, { color: c.text }]}>{d.difficulty}</Text>
                    <Text style={[styles.cardMeta, { color: c.textMuted }]}>
                      {correct}✓ · {wrong}✗ · {total} questions
                    </Text>
                  </View>
                  <Text style={[styles.diffPct, { color: c.primary }]}>{acc}%</Text>
                </View>
              );
            })}
          </View>
        ) : null}

        {analytics.timeEfficiency ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.primary }]}>Time efficiency</Text>
            <View style={styles.pillGrid}>
              <Pill label="Total time" value={formatDuration(analytics.timeEfficiency.totalTimeTaken)} />
              <Pill
                label="Time on wrong Qs"
                value={formatDuration(analytics.timeEfficiency.timeWastedOnWrongQuestions)}
              />
              <Pill label="Slowest subject" value={labelSubject(analytics.timeEfficiency.slowestSubject)} />
              <Pill label="Fastest subject" value={labelSubject(analytics.timeEfficiency.fastestSubject)} />
            </View>
          </View>
        ) : null}

        {chapters.length > 0 ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.primary }]}>Chapters to improve</Text>
            {chapters.map((row) => (
              <View key={`${row.subject}-${row.chapter}`} style={[styles.chapterRow, { borderTopColor: c.border }]}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.chapterTitle, { color: c.text }]}>{row.chapter}</Text>
                  <Text style={[styles.chapterSub, { color: c.textMuted }]}>{labelSubject(row.subject)}</Text>
                </View>
                <Text style={[styles.chapterPct, { color: c.primary }, row.accuracy < 50 && styles.chapterPctBad]}>
                  {Math.round(row.accuracy)}%
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {observations.map((line, i) => (
          <View key={i} style={styles.insightCard}>
            <Text style={styles.insightText}>{line}</Text>
          </View>
        ))}

        {rec?.actionPlan ? (
          <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={[styles.sectionTitle, { color: c.primary }]}>Recommended study plan</Text>
            {rec.focusAreas?.length ? (
              <View style={styles.chipRow}>
                {rec.focusAreas.map((area) => (
                  <View key={area} style={styles.chip}>
                    <Text style={styles.chipText}>{area}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {(['today', 'thisWeek', 'beforeNextExam'] as const).map((key) => {
              const items = rec.actionPlan?.[key];
              if (!items?.length) return null;
              const title =
                key === 'today' ? 'Today' : key === 'thisWeek' ? 'This week' : 'Before next exam';
              return (
                <View key={key} style={styles.planBlock}>
                  <Text style={[styles.planTitle, { color: c.primary }]}>{title}</Text>
                  {items.map((item) => (
                    <Text key={item} style={[styles.planItem, { color: c.textSecondary }]}>
                      • {item}
                    </Text>
                  ))}
                </View>
              );
            })}
          </View>
        ) : null}

        {onReview ? (
          <Pressable style={[styles.primaryBtn, { backgroundColor: c.primary }]} onPress={onReview}>
            <Text style={styles.primaryBtnText}>Review answers</Text>
          </Pressable>
        ) : null}
        <Pressable
          style={[styles.outlineBtn, { borderColor: c.border, backgroundColor: c.surface }]}
          onPress={onBack}
        >
          <Text style={[styles.outlineBtnText, { color: c.primary }]}>Back to exams</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function StatBox({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: 'green' | 'red' | 'gray' | 'blue';
}) {
  const { colors: c } = useAppAppearance();
  const bg = { green: '#ecfdf5', red: '#fef2f2', gray: c.chipBg, blue: '#eff6ff' }[tone];
  const fg = { green: '#059669', red: '#dc2626', gray: c.textMuted, blue: '#2563eb' }[tone];
  return (
    <View style={[styles.statBox, { backgroundColor: bg }]}>
      <Text style={[styles.statValue, { color: fg }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: c.textSecondary }]}>{label}</Text>
    </View>
  );
}

function SubjectBar({ label, pct, meta }: { label: string; pct: number; meta: string }) {
  const { colors: c } = useAppAppearance();
  return (
    <View style={styles.subjectRow}>
      <View style={styles.barHeader}>
        <Text style={[styles.subjectName, { color: c.text }]}>{label}</Text>
        <Text style={[styles.barValue, { color: c.textMuted }]}>
          {pct}% · {meta}
        </Text>
      </View>
      <View style={[styles.barTrack, { backgroundColor: c.chipBg }]}>
        <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: '#6366f1' }]} />
      </View>
    </View>
  );
}

function Pill({ label, value }: { label: string; value: string }) {
  const { colors: c } = useAppAppearance();
  return (
    <View style={[styles.pill, { backgroundColor: c.chipBg, borderColor: c.border }]}>
      <Text style={[styles.pillLabel, { color: c.textMuted }]}>{label}</Text>
      <Text style={[styles.pillValue, { color: c.primary }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['3'],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerKicker: { fontSize: 10, fontWeight: '700', color: '#4f46e5', textTransform: 'uppercase' },
  headerTitle: { fontSize: 16, fontWeight: '800' },
  pad: { padding: spacing['4'], paddingBottom: spacing['8'], gap: spacing['3'] },
  hero: { borderRadius: radius.xl, padding: spacing['4'] },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  heroLabel: { color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: '600' },
  heroScore: { color: '#fff', fontSize: 44, fontWeight: '900', marginTop: 4 },
  heroMeta: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 4 },
  heroStrategy: { color: 'rgba(255,255,255,0.9)', marginTop: 12, lineHeight: 20, fontSize: 13 },
  riskBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  riskText: { fontSize: 11, fontWeight: '800' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBox: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radius.lg,
    padding: 12,
    alignItems: 'center',
  },
  statValue: { fontSize: 20, fontWeight: '900' },
  statLabel: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  card: {
    borderRadius: radius.lg,
    padding: spacing['4'],
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  cardMeta: { fontSize: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '800', marginBottom: 4 },
  rankRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  rankIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#fef3c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankValue: { fontSize: 24, fontWeight: '900' },
  rankTotal: { fontSize: 14, fontWeight: '400' },
  barRow: { marginBottom: 8 },
  barHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  barLabel: { fontSize: 13, fontWeight: '600' },
  barValue: { fontSize: 12 },
  barTrack: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 4 },
  subjectRow: { marginBottom: 10 },
  subjectName: { fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  conceptGrid: { flexDirection: 'row', gap: 8 },
  conceptBox: {
    flex: 1,
    borderRadius: radius.md,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  conceptType: { fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  conceptPct: { fontSize: 28, fontWeight: '900', marginTop: 4 },
  conceptMeta: { fontSize: 10, marginTop: 4 },
  diffRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    padding: 10,
    marginBottom: 6,
  },
  diffTitle: { fontSize: 13, fontWeight: '700', textTransform: 'capitalize' },
  diffPct: { fontWeight: '800', fontSize: 14 },
  pillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    width: '48%',
    flexGrow: 1,
    borderRadius: radius.md,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillLabel: { fontSize: 11 },
  pillValue: { fontSize: 13, fontWeight: '800', marginTop: 2, textTransform: 'capitalize' },
  chapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  chapterTitle: { fontSize: 13, fontWeight: '700' },
  chapterSub: { fontSize: 11 },
  chapterPct: { fontWeight: '800', fontSize: 14 },
  chapterPctBad: { color: '#dc2626' },
  insightCard: { backgroundColor: '#ecfdf5', borderRadius: radius.md, padding: 12 },
  insightText: { color: '#065f46', lineHeight: 20, fontSize: 13 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  chip: { backgroundColor: '#eef2ff', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  chipText: { fontSize: 12, fontWeight: '600', color: '#4338ca' },
  planBlock: { marginTop: 8 },
  planTitle: { fontSize: 13, fontWeight: '800', marginBottom: 4 },
  planItem: { fontSize: 13, lineHeight: 20, marginLeft: 4 },
  primaryBtn: {
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  outlineBtn: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  outlineBtnText: { fontWeight: '700' },
});
