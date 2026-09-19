import { useEffect, useMemo, useState, useLayoutEffect } from 'react';
import {
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useNavigation } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { AbacusQuestionPanel } from '@/src/components/abacus/AbacusQuestionPanel';
import { AbacusSessionResultView } from '@/src/components/abacus/AbacusSessionResultView';
import { AbacusPhysicalPracticeSheet } from '@/src/components/abacus/AbacusPhysicalPracticeSheet';
import { InteractiveSoroban } from '@/src/components/abacus/InteractiveSoroban';
import { type AbacusPortalRole } from '@/src/components/abacus/AbacusModeTopNav';
import { AbacusPortalCatalogDropdowns } from '@/src/components/abacus/AbacusPortalCatalogDropdowns';
import { SaButton, SaMessage } from '@/src/components/super-admin/form-ui';
import { useAbacusLandscape } from '@/src/hooks/useAbacusLandscape';
import { noteModuleUsageActivity, noteModuleUsagePlayback } from '@/src/hooks/use-module-usage-tracker';
import {
  assessmentTimeLimitSec,
  defaultQuestionCount,
  formatAbacusQuestion,
  practiceIntroSubtitle,
  practiceIntroTitle,
  practiceModeLabel,
  allowsDecimalAnswers,
  requiresManualAnswerEntry,
  sanitizeDecimalAnswerInput,
  scoreAbacusAnswer,
  type PracticeMode,
} from '@/src/lib/abacus/practice-utils';
import { formatAbacusAccessDisplay, formatAbacusCeilingLabel } from '@/src/lib/abacus/access';
import {
  generateAbacusQuestionSet,
  saveAbacusPracticeResult,
  fetchAbacusPortalCatalog,
} from '@/src/lib/abacus/portal';
import type {
  AbacusPortalCatalogCategory,
  AbacusPortalProfile,
  AbacusQuestionSet,
} from '@/src/lib/abacus/types';
import { colors, radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useRoleTabBarOptions, useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';
import { Ionicons } from '@expo/vector-icons';

type Props = {
  mode: PracticeMode;
  profile: AbacusPortalProfile;
  badge: string;
  portalRole: AbacusPortalRole;
  routeBase?: string;
  onComplete?: () => void;
  onViewAllResults?: () => void;
  /** Return to the Abacus program hub (My Programs → Abacus). */
  onBackHub?: () => void;
};

type Phase = 'intro' | 'active' | 'done';

export function AbacusPracticeFlow({
  mode,
  profile,
  badge,
  portalRole,
  routeBase,
  onComplete,
  onViewAllResults,
  onBackHub,
}: Props) {
  const navigation = useNavigation();
  const { colors: appearance } = useAppAppearance();
  const { screenOptions } = useRoleTabBarOptions();
  const tabBarInset = useTabBarBottomInset();
  const scrollContentStyle = useMemo(
    () => ({ paddingBottom: tabBarInset + spacing.lg }),
    [tabBarInset],
  );
  const [phase, setPhase] = useState<Phase>('intro');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [questionSet, setQuestionSet] = useState<AbacusQuestionSet | null>(null);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answer, setAnswer] = useState('');
  const [abacusAnswer, setAbacusAnswer] = useState(0);
  const [sorobanResetKey, setSorobanResetKey] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [paneSize, setPaneSize] = useState({ w: 0, h: 0 });
  const [catalog, setCatalog] = useState<AbacusPortalCatalogCategory[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [category, setCategory] = useState(profile.user.category);
  const [level, setLevel] = useState(profile.user.level);
  const [userAnswers, setUserAnswers] = useState<number[]>([]);
  const [physicalAnswers, setPhysicalAnswers] = useState<string[]>([]);
  const [manualAnswer, setManualAnswer] = useState('');
  const [timeTakenSec, setTimeTakenSec] = useState(0);
  const [saveError, setSaveError] = useState('');

  const showSoroban = mode === 'practice' || mode === 'assessment';
  const usesCatalogIntro =
    mode === 'practice' || mode === 'assessment' || mode === 'physical-practice';
  const sessionOpen = phase === 'active' && showSoroban;
  useAbacusLandscape(sessionOpen);

  // Keep module-usage heartbeats alive during hands-off / Modal practice
  // (Modal sits outside the root tracker touch wrapper; idle would otherwise cut time).
  useEffect(() => {
    if (phase !== 'active') {
      noteModuleUsagePlayback(false);
      return;
    }
    noteModuleUsagePlayback(true);
    noteModuleUsageActivity();
    const id = setInterval(() => noteModuleUsageActivity(), 20_000);
    return () => {
      clearInterval(id);
      noteModuleUsagePlayback(false);
    };
  }, [phase]);

  // Restore the floating glass tab bar (theme-aware) when leaving practice.
  useLayoutEffect(() => {
    const visibleStyle = screenOptions.tabBarStyle;
    return () => {
      navigation.getParent()?.setOptions({ tabBarStyle: visibleStyle });
    };
  }, [navigation, screenOptions.tabBarStyle]);

  const onSorobanPaneLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setPaneSize({ w: width, h: height });
  };

  useEffect(() => {
    if (!usesCatalogIntro || phase !== 'intro') return;
    let cancelled = false;
    setCatalogLoading(true);
    void fetchAbacusPortalCatalog()
      .then((data) => {
        if (cancelled) return;
        const cats = data.categories || [];
        setCatalog(cats);
        const cat =
          cats.find((c) => c.category === profile.user.category) || cats[0];
        if (cat) {
          setCategory(cat.category);
          const lvl =
            cat.levels.find((l) => l.level_name === profile.user.level) ||
            cat.levels[0];
          if (lvl) setLevel(lvl.level_name);
        }
      })
      .catch(() => {
        if (!cancelled) setMsg('Could not load catalog');
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [usesCatalogIntro, phase, profile.user.category, profile.user.level]);

  const ceilingLabel = useMemo(
    () => formatAbacusCeilingLabel(profile.user.category, profile.user.level),
    [profile.user.category, profile.user.level],
  );
  const unlockedLabel = useMemo(
    () =>
      formatAbacusAccessDisplay(
        profile.user.accessSummary,
        profile.user.category,
        profile.user.level,
      ),
    [profile.user.accessSummary, profile.user.category, profile.user.level],
  );

  const limit = assessmentTimeLimitSec(mode);
  const questions = questionSet?.questions || [];
  const current = questions[index];
  const total = questions.length;
  const manualAnswerEntry = useMemo(
    () => requiresManualAnswerEntry(questionSet?.category ?? category, questionSet?.levelName ?? level),
    [questionSet?.category, questionSet?.levelName, category, level],
  );
  const decimalAnswersAllowed = useMemo(
    () => allowsDecimalAnswers(questionSet?.category ?? category, questionSet?.levelName ?? level),
    [questionSet?.category, questionSet?.levelName, category, level],
  );

  useEffect(() => {
    if (phase !== 'active' || !limit) return;
    const timer = setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      setElapsed(sec);
      if (sec >= limit) {
        void finishSession(questionSet, score, startedAt, userAnswers);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, limit, startedAt, score, questionSet, userAnswers]);

  const startSession = async () => {
    setBusy(true);
    setMsg('');
    try {
      const catRow = catalog.find((c) => c.category === category);
      const levelRow = catRow?.levels.find((l) => l.level_name === level);
      if (!catRow || !levelRow) {
        setMsg('Select a valid category and level before starting.');
        return;
      }

      const set = await generateAbacusQuestionSet({
        category: catRow.category,
        level: levelRow.level_name,
        mode,
        count: defaultQuestionCount(mode),
      });
      setQuestionSet(set);
      setIndex(0);
      setScore(0);
      setAnswer('');
      setAbacusAnswer(0);
      setUserAnswers([]);
      setPhysicalAnswers(Array(set.questions.length).fill(''));
      setManualAnswer('');
      setSaveError('');
      setTimeTakenSec(0);
      setSorobanResetKey((k) => k + 1);
      setStartedAt(Date.now());
      setElapsed(0);
      setPhase('active');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not start session');
    } finally {
      setBusy(false);
    }
  };

  const finishSession = async (
    set: AbacusQuestionSet | null,
    finalScore: number,
    startMs: number,
    answersSnapshot?: number[],
  ) => {
    if (!set) return;
    setBusy(true);
    setSaveError('');
    const elapsedSec = Math.floor((Date.now() - startMs) / 1000);
    try {
      await saveAbacusPracticeResult({
        mode,
        category: set.category,
        level_name: set.levelName,
        level_rank: set.levelRank,
        score: finalScore,
        total: set.questions.length,
        time_taken: elapsedSec,
        question_set_id: set.id,
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save result');
    }
    if (answersSnapshot) setUserAnswers(answersSnapshot);
    setScore(finalScore);
    setTimeTakenSec(elapsedSec);
    setPhase('done');
    onComplete?.();
    setBusy(false);
  };

  const resetSession = () => {
    setPhase('intro');
    setQuestionSet(null);
    setIndex(0);
    setScore(0);
    setUserAnswers([]);
    setPhysicalAnswers([]);
    setManualAnswer('');
    setAnswer('');
    setAbacusAnswer(0);
    setSaveError('');
    setTimeTakenSec(0);
    setMsg('');
  };

  const exitActiveSession = () => {
    if (mode === 'assessment') {
      void finishSession(questionSet, score, startedAt, userAnswers);
      return;
    }
    resetSession();
  };

  useEffect(() => {
    if (phase !== 'active' || mode === 'assessment') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      resetSession();
      return true;
    });
    return () => sub.remove();
  }, [phase, mode]);

  const submitPhysicalAnswers = () => {
    if (!questionSet) return;
    const parsed: number[] = questions.map((q, i) => {
      const raw = physicalAnswers[i]?.trim() ?? '';
      return raw === '' ? Number.NaN : Number(raw);
    });
    if (parsed.every((v) => Number.isNaN(v))) {
      setMsg('Please answer at least one question');
      return;
    }
    setMsg('');
    let finalScore = 0;
    questions.forEach((q, i) => {
      const val = parsed[i];
      if (!Number.isNaN(val) && scoreAbacusAnswer(val, Number(q.total))) {
        finalScore += 1;
      }
    });
    void finishSession(questionSet, finalScore, startedAt, parsed);
  };

  const submitAnswer = () => {
    if (!current || !questionSet) return;
    const parsed = manualAnswerEntry
      ? Number(manualAnswer.trim())
      : showSoroban
        ? abacusAnswer
        : Number(answer.trim());
    const nextAnswers = [...userAnswers, parsed];
    const correct = scoreAbacusAnswer(parsed, Number(current.total));
    const nextScore = score + (correct ? 1 : 0);
    setAnswer('');
    setManualAnswer('');
    setAbacusAnswer(0);

    if (index + 1 >= total) {
      void finishSession(questionSet, nextScore, startedAt, nextAnswers);
      return;
    }
    setUserAnswers(nextAnswers);
    setScore(nextScore);
    setIndex((i) => i + 1);
    setSorobanResetKey((k) => k + 1);
  };

  const canSubmit = manualAnswerEntry
    ? Boolean(manualAnswer.trim())
    : showSoroban
      ? true
      : Boolean(answer.trim());

  const timerLabel = useMemo(() => {
    if (!limit) return null;
    const left = Math.max(limit - elapsed, 0);
    const m = Math.floor(left / 60);
    const s = left % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }, [limit, elapsed]);

  if (phase === 'intro' && usesCatalogIntro) {
    const startLabel =
      busy ? 'Starting…' : mode === 'assessment' ? 'Start Assessment' : 'Start Practice';
    const questionCount = defaultQuestionCount(mode);
    const timeLimit = assessmentTimeLimitSec(mode);

    return (
      <ScrollView style={[styles.root, { backgroundColor: appearance.bg }]} contentContainerStyle={scrollContentStyle}>
        <AbacusPortalHeader
          portalRole={portalRole}
          routeBase={routeBase}
          title={practiceIntroTitle(mode)}
          subtitle={profile.school?.name || practiceIntroSubtitle(mode, category, level)}
          badge={badge}
          onBack={onBackHub}
        />
        <View style={styles.setupBar}>
          <Text style={styles.accessHint}>Assigned up to {ceilingLabel}</Text>
          {unlockedLabel && unlockedLabel !== ceilingLabel ? (
            <Text style={styles.accessHint}>Unlocked: {unlockedLabel}</Text>
          ) : null}
          <AbacusPortalCatalogDropdowns
            catalog={catalog}
            category={category}
            level={level}
            onCategoryChange={setCategory}
            onLevelChange={setLevel}
            loading={catalogLoading}
          />

          <View style={styles.introMetaRow}>
            <View style={styles.introMetaChip}>
              <Text style={styles.introMetaText}>{questionCount} questions</Text>
            </View>
            {timeLimit ? (
              <View style={[styles.introMetaChip, styles.introMetaTimer]}>
                <Text style={styles.introMetaTimerText}>
                  {Math.floor(timeLimit / 60)}:{String(timeLimit % 60).padStart(2, '0')} timer
                </Text>
              </View>
            ) : null}
          </View>

          {mode === 'physical-practice' ? (
            <Text style={styles.setupHintText}>
              {manualAnswerEntry
                ? decimalAnswersAllowed
                  ? `All ${questionCount} questions on one sheet. Use your abacus kit, then type each answer (decimals allowed).`
                  : `All ${questionCount} questions on one sheet. Use your abacus kit, then type each answer.`
                : `All ${questionCount} questions appear on one sheet. Use your real abacus, then enter each answer.`}
            </Text>
          ) : mode === 'practice' ? (
            <Text style={styles.setupHintText}>
              {manualAnswerEntry
                ? decimalAnswersAllowed
                  ? 'Use your abacus kit and type each answer below the question (decimals allowed).'
                  : 'Type your answer for each question (Seniors Level 4+).'
                : 'Screen rotates to landscape with the interactive soroban.'}
            </Text>
          ) : (
            <Text style={styles.setupHintText}>
              {manualAnswerEntry
                ? decimalAnswersAllowed
                  ? 'Timed test. Use your abacus kit and type each answer (decimals allowed).'
                  : 'Timed test. Type your answer for each question.'
                : 'Complete all questions before time runs out. Screen rotates to landscape.'}
            </Text>
          )}

          <SaButton
            label={startLabel}
            onPress={() => void startSession()}
            loading={busy}
            disabled={!category || !level || catalogLoading}
          />
        </View>
        <SaMessage text={msg} type={msg ? 'error' : 'info'} />
      </ScrollView>
    );
  }

  if (phase === 'intro') {
    return (
      <ScrollView style={[styles.root, { backgroundColor: appearance.bg }]} contentContainerStyle={scrollContentStyle}>
        <AbacusPortalHeader
          portalRole={portalRole}
          routeBase={routeBase}
          title={practiceModeLabel(mode)}
          subtitle={profile.school?.name || `${profile.user.category} · Level ${profile.user.level}`}
          badge={badge}
          onBack={onBackHub}
        />
        <View style={styles.body}>
          <SaMessage text={msg} type={msg ? 'error' : 'info'} />
          <Text style={styles.hint}>Use your real abacus, then type each answer.</Text>
          <SaButton
            label={busy ? 'Starting…' : 'Start session'}
            onPress={() => void startSession()}
            loading={busy}
          />
        </View>
      </ScrollView>
    );
  }

  if (phase === 'done' && questionSet) {
    return (
      <AbacusSessionResultView
        mode={mode}
        badge={badge}
        portalRole={portalRole}
        score={score}
        total={total}
        category={questionSet.category}
        levelName={questionSet.levelName}
        timeTakenSec={timeTakenSec}
        questions={questions}
        userAnswers={userAnswers}
        saveError={saveError}
        schoolName={profile.school?.name}
        onRetry={resetSession}
        onViewAllResults={onViewAllResults}
      />
    );
  }

  if (phase === 'active' && mode === 'physical-practice' && questionSet) {
    return (
      <ScrollView
        style={[styles.root, { backgroundColor: appearance.bg }]}
        contentContainerStyle={styles.physicalScrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <AbacusPortalHeader
          portalRole={portalRole}
          title={practiceModeLabel(mode)}
          subtitle={profile.school?.name || `${questionSet.category} · ${questionSet.levelName}`}
          badge={badge}
          onBack={resetSession}
          showModeNav={false}
        />
        <SaMessage text={msg} type={msg ? 'error' : 'info'} />
        <AbacusPhysicalPracticeSheet
          questions={questions}
          answers={physicalAnswers}
          allowDecimalAnswers={decimalAnswersAllowed}
          onChangeAnswer={(i, value) => {
            setPhysicalAnswers((prev) => {
              const next = [...prev];
              next[i] = decimalAnswersAllowed
                ? sanitizeDecimalAnswerInput(value)
                : value.replace(/[^\d]/g, '');
              return next;
            });
          }}
          onSubmit={submitPhysicalAnswers}
          onClear={() => {
            setPhysicalAnswers(Array(questions.length).fill(''));
            setMsg('');
          }}
          busy={busy}
        />
      </ScrollView>
    );
  }

  if (!current) return <LoadingView label="Loading questions…" />;

  if (showSoroban) {
    return (
      <Modal
        visible={sessionOpen}
        animationType="fade"
        statusBarTranslucent
        supportedOrientations={['landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={exitActiveSession}
      >
        <SafeAreaView style={[styles.landscapeRoot, { backgroundColor: appearance.bg }]} edges={['top', 'bottom', 'left', 'right']}>
          <View style={styles.landscapeRow}>
            <View
              style={[
                styles.mainPanel,
                {
                  backgroundColor: appearance.surfaceElevated,
                  borderColor: appearance.border,
                },
              ]}
            >
              <View style={styles.sorobanPane} onLayout={onSorobanPaneLayout}>
                <InteractiveSoroban
                  variant="landscape"
                  embedded
                  resetKey={sorobanResetKey}
                  layoutWidth={paneSize.w}
                  layoutHeight={paneSize.h}
                  onValueChange={(value) => setAbacusAnswer(value)}
                />
              </View>
            </View>

            <View
              style={[
                styles.questionPane,
                {
                  backgroundColor: appearance.surface,
                  borderColor: appearance.border,
                },
              ]}
            >
              {mode === 'practice' ? (
                <View style={styles.questionPaneHead}>
                  <Pressable
                    style={[
                      styles.landscapeBackBtn,
                      {
                        backgroundColor: appearance.surfaceElevated,
                        borderColor: appearance.border,
                      },
                    ]}
                    onPress={resetSession}
                    accessibilityRole="button"
                    accessibilityLabel="Back"
                  >
                    <Ionicons name="chevron-back" size={20} color={appearance.text} />
                    <Text style={[styles.landscapeBackText, { color: appearance.text }]}>Back</Text>
                  </Pressable>
                </View>
              ) : null}
              <SaMessage text={msg} type="error" />
              <View style={styles.questionPaneBody}>
                <AbacusQuestionPanel
                  variant="landscape"
                  question={current}
                  questionIndex={index}
                  answer={abacusAnswer}
                  manualEntry={manualAnswerEntry}
                  allowDecimals={decimalAnswersAllowed}
                  manualAnswer={manualAnswer}
                  onManualAnswerChange={setManualAnswer}
                  onNext={submitAnswer}
                  isLast={index + 1 >= total}
                  busy={busy}
                  timerLabel={timerLabel}
                  canSubmit={canSubmit}
                />
              </View>
              <Pressable onPress={() => void finishSession(questionSet, score, startedAt, userAnswers)}>
                <Text style={[styles.endEarly, { color: appearance.accent }]}>End early</Text>
              </Pressable>
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    );
  }

  return (
    <ScrollView style={[styles.root, { backgroundColor: appearance.bg }]} contentContainerStyle={scrollContentStyle}>
      <AbacusPortalHeader
        portalRole={portalRole}
        title={practiceModeLabel(mode)}
        subtitle={profile.school?.name || `Question ${index + 1} of ${total}`}
        badge={badge}
        onBack={resetSession}
        showModeNav={false}
      />
      <View style={styles.body}>
        <SaMessage text={msg} type="error" />
        <View style={styles.questionCard}>
          <Text style={styles.questionLabel}>Solve</Text>
          <Text style={styles.question}>{formatAbacusQuestion(current!)}</Text>
        </View>
        <Text style={styles.inputLabel}>Your answer</Text>
        <TextInput
          style={styles.input}
          value={answer}
          onChangeText={setAnswer}
          keyboardType="numeric"
          placeholder="Enter answer"
          placeholderTextColor={colors.textMuted}
        />
        <SaButton
          label={index + 1 >= total ? 'Submit' : 'Next'}
          onPress={submitAnswer}
          disabled={!canSubmit || busy}
          loading={busy && index + 1 >= total}
        />
        <Text style={styles.progress}>Score so far: {score}/{index}</Text>
        <Pressable onPress={() => void finishSession(questionSet, score, startedAt, userAnswers)}>
          <Text style={styles.endEarly}>End session early</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  /** Sheet already clears the floating tab bar; keep a small scroll cushion only. */
  physicalScrollContent: { paddingBottom: spacing.md },
  body: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: spacing.md },
  hint: { color: colors.textMuted, fontSize: 14, lineHeight: 20, marginBottom: spacing.lg },
  accessHint: {
    color: colors.textMuted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.sm,
  },
  setupBar: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.sm,
  },
  setupHint: { color: colors.textMuted, textAlign: 'center', padding: spacing.md },
  setupHintText: { color: colors.textMuted, fontSize: 13, lineHeight: 18 },
  introMetaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  introMetaChip: {
    backgroundColor: colors.surfaceMint,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  introMetaText: { fontSize: 12, fontWeight: '600', color: colors.navy },
  introMetaTimer: { backgroundColor: colors.surfaceMint, borderWidth: 1, borderColor: colors.borderMint },
  introMetaTimerText: { fontSize: 12, fontWeight: '700', color: colors.emeraldDark },
  landscapeRoot: { flex: 1, backgroundColor: colors.abacus.pageBg },
  landscapeRow: { flex: 1, flexDirection: 'row', paddingHorizontal: spacing.xs },
  mainPanel: {
    flex: 8,
    minWidth: 0,
    minHeight: 0,
    backgroundColor: colors.abacus.panelAbacus,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.abacus.borderLight,
    marginRight: spacing.xs,
    overflow: 'hidden',
  },
  questionPaneHead: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  landscapeBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.abacus.borderLight,
  },
  landscapeBackText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.navy,
  },
  sorobanPane: {
    flex: 1,
    minHeight: 0,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'flex-start',
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.xs,
  },
  questionPane: {
    flex: 2,
    minWidth: 0,
    backgroundColor: colors.abacus.panelQuestion,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.abacus.border,
    paddingHorizontal: spacing.sm,
    paddingTop: 4,
    paddingBottom: spacing.xs,
    justifyContent: 'flex-start',
  },
  questionPaneBody: {
    flex: 1,
    minHeight: 0,
    justifyContent: 'flex-start',
    alignItems: 'stretch',
  },
  questionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.md,
  },
  questionCardLandscape: {
    backgroundColor: colors.surfaceMint,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  questionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  question: { fontSize: 32, fontWeight: '800', color: colors.navy, letterSpacing: -0.5 },
  questionLandscape: { fontSize: 22, fontWeight: '800', color: colors.navy },
  inputLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.borderMint,
    borderRadius: radius.md,
    padding: 14,
    fontSize: 20,
    fontWeight: '700',
    color: colors.text,
    backgroundColor: colors.surface,
    marginBottom: spacing.md,
  },
  progress: { textAlign: 'center', color: colors.textMuted, marginTop: spacing.md, fontSize: 13 },
  endEarly: {
    textAlign: 'center',
    color: colors.abacus.accent,
    fontWeight: '600',
    marginTop: spacing.xs,
    paddingBottom: spacing.xs,
    fontSize: 14,
  },
  timer: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surfaceMint,
    borderWidth: 1,
    borderColor: colors.borderMint,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    marginBottom: spacing.sm,
  },
  timerText: { color: colors.emeraldDark, fontWeight: '700', fontSize: 15 },
  doneCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderMint,
    marginBottom: spacing.lg,
  },
  doneScore: { fontSize: 48, fontWeight: '800', color: colors.emerald },
  doneSub: { fontSize: 16, color: colors.textMuted, marginTop: 4 },
  abacusAnswerBox: {
    backgroundColor: colors.surfaceMint,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    alignItems: 'center',
  },
  abacusAnswerLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase' },
  abacusAnswerValue: { fontSize: 24, fontWeight: '800', color: colors.emerald, marginTop: 4 },
});
