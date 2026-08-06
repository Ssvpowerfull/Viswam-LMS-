import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { useFocusEffect, useNavigation, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { InteractiveSoroban } from '@/src/components/abacus/InteractiveSoroban';
import { AbacusTeacherQuestionField } from '@/src/components/abacus/AbacusTeacherQuestionField';
import {
  applyTeacherStep,
  buildTeacherSteps,
  replayTeacherSteps,
  calculateTeacherExpression,
  emptyTeacherRods,
  formatBoardValue,
  formatTeacherAnswerDisplay,
  rodsFromAnswerDisplay,
  type TeacherSolveStep,
} from '@/src/lib/abacus/teacher-tool-solver';
import { useAbacusLandscape } from '@/src/hooks/useAbacusLandscape';
import {
  teacherTabBarBottomInset,
  teacherTabBarStyle,
} from '@/src/lib/abacus/teacher-tab-bar';
import { validateTeacherQuestionForLevel } from '@/src/lib/abacus/teacher-question-level';
import type { AbacusPortalProfile } from '@/src/lib/abacus/types';
import { TEACHER_TOOL_LABEL } from '@/src/lib/abacus/practice-utils';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  profile: AbacusPortalProfile;
  /** Leave Tutorial (X / Android system back). Prefer explicit nav like about.tsx. */
  onLeave?: () => void;
};

export function AbacusTeacherToolPanel({ profile, onLeave }: Props) {
  const navigation = useNavigation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarBottom = teacherTabBarBottomInset(insets.bottom);

  const [paneSize, setPaneSize] = useState({ w: 0, h: 0 });
  const [question, setQuestion] = useState('');
  const [rods, setRods] = useState(emptyTeacherRods);
  const [steps, setSteps] = useState<TeacherSolveStep[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [sessionReady, setSessionReady] = useState(false);
  const [technique, setTechnique] = useState('Ready');
  const [answer, setAnswer] = useState('—');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [stepsAllowed, setStepsAllowed] = useState(true);
  const [stepLines, setStepLines] = useState<string[]>([]);
  const [highlightRod, setHighlightRod] = useState<number | null>(null);
  const [decimalPlaces, setDecimalPlaces] = useState(0);
  const [classroomOpen, setClassroomOpen] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const [sideColumnHeight, setSideColumnHeight] = useState(0);
  const stepsScrollRef = useRef<ScrollView>(null);

  const boardValue = useMemo(() => formatBoardValue(rods, decimalPlaces), [rods, decimalPlaces]);

  const tabBarVisibleStyle = useMemo(
    () => teacherTabBarStyle(tabBarBottom, 'default'),
    [tabBarBottom],
  );

  const leaveClassroom = useCallback(() => {
    setKeypadOpen(false);
    setClassroomOpen(false);
    if (onLeave) {
      onLeave();
      return;
    }
    const parent = navigation.getParent();
    if (parent && 'navigate' in parent) {
      (parent as { navigate: (name: string) => void }).navigate('index');
      return;
    }
    if (router.canGoBack()) {
      router.back();
    }
  }, [navigation, onLeave, router]);

  useFocusEffect(
    useCallback(() => {
      setClassroomOpen(true);
      const parent = navigation.getParent();
      parent?.setOptions({ tabBarStyle: teacherTabBarStyle(tabBarBottom, 'hidden') });
      return () => {
        setClassroomOpen(false);
        parent?.setOptions({ tabBarStyle: tabBarVisibleStyle });
      };
    }, [navigation, tabBarBottom, tabBarVisibleStyle]),
  );

  // Android system back (nav bar <): close keypad first, else leave Tutorial.
  // Modal onRequestClose alone is unreliable with expo-router + translucent nav.
  useEffect(() => {
    if (!classroomOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (keypadOpen) {
        setKeypadOpen(false);
        return true;
      }
      leaveClassroom();
      return true;
    });
    return () => sub.remove();
  }, [classroomOpen, keypadOpen, leaveClassroom]);

  useAbacusLandscape(classroomOpen);

  const controlsMaxHeight = useMemo(() => {
    if (sideColumnHeight <= 0) return undefined;
    // Ceiling only — controls stay content-sized; steps take the leftover space.
    return Math.max(140, Math.floor(sideColumnHeight * 0.55));
  }, [sideColumnHeight]);

  const stepsCardHeight = useMemo(() => {
    if (sideColumnHeight <= 0) return undefined;
    const reservedForControls = controlsMaxHeight ?? Math.floor(sideColumnHeight * 0.55);
    const verticalGap = spacing.xs;
    return Math.max(180, sideColumnHeight - reservedForControls - verticalGap);
  }, [controlsMaxHeight, sideColumnHeight]);

  useEffect(() => {
    if (stepLines.length === 0) return;
    requestAnimationFrame(() => {
      stepsScrollRef.current?.scrollToEnd({ animated: true });
    });
  }, [stepLines.length]);

  // Empty question must never keep a stale level notice / answer-only status.
  useEffect(() => {
    if (question.trim()) return;
    setError('');
    setNotice('');
    setStepsAllowed(true);
    setSteps([]);
    setStepIndex(0);
    setSessionReady(false);
    setTechnique('Ready');
    setAnswer('—');
    setStepLines([]);
    setHighlightRod(null);
    setDecimalPlaces(0);
    setRods(emptyTeacherRods());
  }, [question]);

  const dismissKeypad = useCallback(() => setKeypadOpen(false), []);

  const resetSessionUi = useCallback(() => {
    setError('');
    setNotice('');
    setStepsAllowed(true);
    setSteps([]);
    setStepIndex(0);
    setSessionReady(false);
    setTechnique('Ready');
    setAnswer('—');
    setStepLines([]);
    setHighlightRod(null);
    setDecimalPlaces(0);
    setRods(emptyTeacherRods());
  }, []);

  const revealAnswerOnBoard = useCallback((label: string, _placesFromSteps?: number) => {
    setAnswer(label);
    const snapped = rodsFromAnswerDisplay(label);
    // Always use the answer's decimal places so Answer and kit match
    // (e.g. 62 not 62.0 with a leftover tenths bead).
    setDecimalPlaces(snapped.decimalPlaces);
    setRods(snapped.rods);
    setHighlightRod(null);
    setTechnique('Finished');
  }, []);

  const onQuestionChange = useCallback(
    (next: string) => {
      setQuestion(next);
      // Clear answer immediately when the question is wiped (keypad C / backspace).
      if (!next.trim()) resetSessionUi();
    },
    [resetSessionUi],
  );

  const beginSession = useCallback(
    (raw: string, showAnswerNow: boolean): TeacherSolveStep[] | null => {
      const trimmed = raw.trim();
      if (!trimmed) {
        setError('Enter a question first');
        setNotice('');
        setTechnique('Ready');
        setStepsAllowed(true);
        return null;
      }

      const levelCheck = validateTeacherQuestionForLevel(
        trimmed,
        profile.user.category,
        profile.user.level,
        { demoMode: true },
      );
      if (!levelCheck.ok) {
        setError(levelCheck.message);
        setNotice('');
        setStepsAllowed(true);
        return null;
      }

      const ans = calculateTeacherExpression(trimmed);

      if (!levelCheck.stepsAllowed) {
        setError('');
        setNotice(levelCheck.warning);
        setStepsAllowed(false);
        setSteps([]);
        setStepIndex(0);
        setStepLines([]);
        setHighlightRod(null);
        setSessionReady(false);
        setTechnique('Answer only - step-by-step not available for this question');
        if (showAnswerNow) {
          const label = ans != null ? formatTeacherAnswerDisplay(trimmed, ans) : '—';
          revealAnswerOnBoard(label, 0);
        } else {
          setDecimalPlaces(0);
          setRods(emptyTeacherRods());
          setAnswer('—');
        }
        return [];
      }

      setNotice('');
      setStepsAllowed(true);

      const { steps: built, answer: computed, error: buildError, warning, decimalPlaces: places } =
        buildTeacherSteps(trimmed);
      if (buildError) {
        setError(buildError);
        return null;
      }

      setError(warning || '');
      setSteps(built);
      setSessionReady(true);

      const label =
        computed != null ? formatTeacherAnswerDisplay(trimmed, computed) : '—';

      if (showAnswerNow) {
        // Answer box + abacus kit must show the same final value.
        const final = built.length > 0 ? replayTeacherSteps(built, built.length) : null;
        setStepLines(final?.stepLines || []);
        setStepIndex(built.length);
        revealAnswerOnBoard(label, places || 0);
        // If answer snap failed (e.g. remainder form), fall back to stepped board.
        if (label.includes('(') && final) {
          setRods(final.rods);
          setDecimalPlaces(places || 0);
        }
      } else {
        setStepIndex(0);
        setStepLines([]);
        setHighlightRod(null);
        setDecimalPlaces(places || 0);
        setRods(emptyTeacherRods());
        setTechnique('Ready');
        // Keep answer hidden while stepping through — reveal on Show answer / finish.
        setAnswer('—');
      }
      return built;
    },
    [profile.user.category, profile.user.level, revealAnswerOnBoard],
  );

  const showAnswer = () => {
    dismissKeypad();
    beginSession(question, true);
  };

  const nextStep = () => {
    dismissKeypad();
    if (!stepsAllowed) {
      return;
    }

    if (stepIndex >= steps.length && steps.length > 0) {
      setTechnique('Finished');
      const ans = calculateTeacherExpression(question);
      if (ans != null) {
        revealAnswerOnBoard(formatTeacherAnswerDisplay(question, ans), decimalPlaces);
      }
      return;
    }

    let activeSteps = steps;
    let idx = stepIndex;

    if (!sessionReady || activeSteps.length === 0) {
      const built = beginSession(question, false);
      if (!built?.length) return;
      activeSteps = built;
      idx = 0;
      // Do not reveal the answer yet — only step the kit.
    }

    if (idx >= activeSteps.length) return;

    const step = activeSteps[idx];
    setStepLines((prev) => [...prev, step.text]);

    if (step.type === 'info') {
      setTechnique(step.tech);
      setHighlightRod(null);
      const nextIdx = idx + 1;
      setStepIndex(nextIdx);
      if (nextIdx >= activeSteps.length) {
        const ans = calculateTeacherExpression(question);
        if (ans != null) {
          revealAnswerOnBoard(formatTeacherAnswerDisplay(question, ans), decimalPlaces);
        } else {
          setTechnique('Finished');
        }
      }
      return;
    }

    setHighlightRod(step.rod);
    const opLabel = step.type === 'set' ? 'set' : step.type === 'add' ? '+' : '-';
    setTechnique(`Technique : ${step.tech}\nStep : ${opLabel} ${step.value}`);
    setRods((prev) => applyTeacherStep(prev, step));
    const nextIdx = idx + 1;
    setStepIndex(nextIdx);

    if (nextIdx >= activeSteps.length) {
      const ans = calculateTeacherExpression(question);
      if (ans != null) {
        // Snap kit to the clean answer so Answer and Board match.
        revealAnswerOnBoard(formatTeacherAnswerDisplay(question, ans), decimalPlaces);
      } else {
        setTechnique('Finished');
      }
    }
  };

  const previousStep = () => {
    dismissKeypad();
    if (!stepsAllowed || !sessionReady || steps.length === 0) return;

    let idx = stepIndex;
    if (idx > steps.length) idx = steps.length;
    if (idx <= 0) return;

    const replayed = replayTeacherSteps(steps, idx - 1);
    setRods(replayed.rods);
    setStepLines(replayed.stepLines);
    setTechnique(replayed.technique);
    setHighlightRod(replayed.highlightRod);
    setStepIndex(idx - 1);
  };

  const clearQuestion = () => {
    dismissKeypad();
    setQuestion('');
    resetSessionUi();
  };

  const resetBoard = () => {
    setHighlightRod(null);
    setRods(emptyTeacherRods());
  };

  const onClassroomSorobanLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setPaneSize({ w: width, h: height });
  };

  return (
    <>
      <View style={styles.placeholder}>
        <Text style={styles.placeholderText}>Teacher classroom opens in landscape…</Text>
      </View>

      <Modal
        visible={classroomOpen}
        animationType="fade"
        presentationStyle="fullScreen"
        statusBarTranslucent
        navigationBarTranslucent
        supportedOrientations={['landscape', 'landscape-left', 'landscape-right']}
        onRequestClose={leaveClassroom}
      >
        <SafeAreaView style={styles.classroomRoot} edges={['top', 'bottom', 'left', 'right']}>
          <View style={styles.classroomRow}>
            <View style={styles.mainPanel}>
              <View style={styles.mainPanelHead}>
                <Text style={styles.mainPanelTitle}>{TEACHER_TOOL_LABEL} · Soroban</Text>
                <View style={styles.headActions}>
                  <Pressable style={styles.ghostBtn} onPress={resetBoard}>
                    <Ionicons name="refresh-outline" size={14} color={colors.navy} />
                    <Text style={styles.ghostBtnText}>Reset</Text>
                  </Pressable>
                  <Pressable style={styles.closeBtn} onPress={leaveClassroom}>
                    <Ionicons name="close" size={16} color={colors.navy} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.sorobanPane} onLayout={onClassroomSorobanLayout}>
                {paneSize.w > 0 && paneSize.h > 0 ? (
                  <InteractiveSoroban
                    variant="landscape"
                    embedded
                    layoutWidth={paneSize.w}
                    layoutHeight={paneSize.h}
                    rods={rods}
                    onRodsChange={setRods}
                    highlightRodIndex={highlightRod}
                    decimalPlaces={decimalPlaces}
                    hideFooter
                    hideTitle
                    rodValueColor={colors.navy}
                  />
                ) : null}
              </View>

              <Text style={styles.boardValueLandscape}>
                Board: <Text style={styles.boardValueNum}>{boardValue}</Text>
              </Text>
            </View>

            <View
              style={styles.sideColumn}
              onLayout={(e) => setSideColumnHeight(e.nativeEvent.layout.height)}
            >
              <View
                style={[
                  styles.controlsCard,
                  controlsMaxHeight != null ? { maxHeight: controlsMaxHeight } : null,
                ]}
              >
                <ScrollView
                  style={styles.controlsScroll}
                  contentContainerStyle={styles.controlsCardContent}
                  keyboardShouldPersistTaps="handled"
                  nestedScrollEnabled
                  showsVerticalScrollIndicator={false}
                  bounces={false}
                >
                {error ? <Text style={styles.errorCompact}>{error}</Text> : null}
                {notice ? <Text style={styles.noticeCompact}>{notice}</Text> : null}

                <AbacusTeacherQuestionField
                  value={question}
                  onChange={onQuestionChange}
                  placeholder="Type question"
                  compact
                  keypadOpen={keypadOpen}
                  onKeypadOpenChange={setKeypadOpen}
                />

                <View style={styles.actionsCompact}>
                  <Pressable style={[styles.btn, styles.btnPrimary]} onPress={showAnswer}>
                    <Text style={styles.btnPrimaryText}>Show answer</Text>
                  </Pressable>
                  <Pressable style={[styles.btn, styles.btnSecondary]} onPress={previousStep}>
                    <Text style={styles.btnSecondaryText}>Previous</Text>
                  </Pressable>
                  <Pressable style={[styles.btn, styles.btnSecondary]} onPress={nextStep}>
                    <Text style={styles.btnSecondaryText}>Next</Text>
                  </Pressable>
                  <Pressable style={[styles.btn, styles.btnOutline]} onPress={clearQuestion}>
                    <Text style={styles.btnOutlineText}>Clear</Text>
                  </Pressable>
                </View>

                <View style={styles.statusRowCompact}>
                  <View style={styles.techniqueBox}>
                    <Ionicons name="bulb-outline" size={14} color={colors.navy} />
                    <Text style={styles.techniqueText} numberOfLines={3}>
                      {technique}
                    </Text>
                  </View>
                  <View style={styles.answerBox}>
                    <Text style={styles.answerText}>
                      Answer: <Text style={styles.answerNum}>{answer}</Text>
                    </Text>
                  </View>
                </View>
                </ScrollView>
              </View>

              <View
                style={[
                  styles.stepsCard,
                  stepsCardHeight != null ? { height: stepsCardHeight, maxHeight: stepsCardHeight } : null,
                ]}
              >
                <View style={styles.stepsGridHead}>
                  <Text style={styles.stepsGridTitle}>Step-by-step</Text>
                  <Text style={styles.stepsGridHint}>
                    {stepLines.length > 0
                      ? `${stepLines.length} step${stepLines.length === 1 ? '' : 's'} shown`
                      : 'Tap Next for steps, or Show answer for the final result'}
                  </Text>
                </View>
                <ScrollView
                  ref={stepsScrollRef}
                  style={styles.stepsScroll}
                  contentContainerStyle={styles.stepsScrollContent}
                  showsVerticalScrollIndicator
                  keyboardShouldPersistTaps="handled"
                  nestedScrollEnabled
                >
                  {stepLines.length ? (
                    stepLines.map((line, i) => (
                      <View key={`${i}-${line.slice(0, 12)}`} style={styles.stepRow}>
                        <View style={styles.stepBadge}>
                          <Text style={styles.stepBadgeText}>{i + 1}</Text>
                        </View>
                        <Text style={styles.stepLineText}>{line}</Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.stepsEmpty}>
                      Steps appear here after Show answer, then tap Next.
                    </Text>
                  )}
                </ScrollView>
              </View>
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  placeholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.abacus.pageBg,
    padding: spacing.lg,
  },
  placeholderText: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textMuted,
    textAlign: 'center',
  },
  classroomRoot: {
    flex: 1,
    backgroundColor: colors.abacus.pageBg,
  },
  classroomRow: {
    flex: 1,
    minHeight: 0,
    flexDirection: 'row',
    padding: spacing.xs,
    gap: spacing.xs,
  },
  mainPanel: {
    flex: 7,
    minWidth: 0,
    minHeight: 0,
    backgroundColor: colors.abacus.panelAbacus,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.abacus.borderLight,
    overflow: 'hidden',
  },
  mainPanelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.abacus.borderLight,
  },
  mainPanelTitle: { fontSize: 12, fontWeight: '700', color: colors.navy },
  headActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  ghostBtnText: { fontSize: 11, fontWeight: '600', color: colors.navy },
  closeBtn: {
    padding: 6,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.6)',
  },
  sorobanPane: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  boardValueLandscape: {
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    color: colors.navy,
    paddingVertical: 4,
  },
  boardValueNum: { fontWeight: '800', color: colors.emerald },
  sideColumn: {
    flex: 3,
    minWidth: 0,
    minHeight: 0,
    flexDirection: 'column',
    gap: spacing.xs,
  },
  controlsCard: {
    flexGrow: 0,
    flexShrink: 1,
    minHeight: 0,
    alignSelf: 'stretch',
    backgroundColor: colors.abacus.panelQuestion,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.abacus.border,
    overflow: 'hidden',
  },
  controlsScroll: {
    flexGrow: 0,
  },
  controlsCardContent: {
    flexGrow: 0,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
  },
  stepsCard: {
    flex: 1,
    flexShrink: 1,
    minHeight: 0,
    backgroundColor: '#fafbfc',
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.abacus.border,
    borderStyle: 'dashed',
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    paddingBottom: spacing.xs,
    overflow: 'hidden',
  },
  stepsGridHead: {
    flexShrink: 0,
    marginBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingBottom: 6,
  },
  stepsGridTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.navy,
  },
  stepsGridHint: {
    fontSize: 10,
    fontWeight: '500',
    color: colors.textMuted,
    marginTop: 2,
  },
  errorCompact: { color: colors.danger, fontSize: 11, marginBottom: 4 },
  noticeCompact: { color: '#b45309', fontSize: 11, marginBottom: 4, lineHeight: 15 },
  textareaCompact: {
    minHeight: 40,
    maxHeight: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    padding: 8,
    fontSize: 14,
    fontWeight: '600',
    color: colors.navy,
    marginBottom: 6,
  },
  actionsCompact: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 6 },
  btn: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 72,
    paddingHorizontal: 8,
    paddingVertical: 9,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  btnPrimary: { backgroundColor: colors.emerald },
  btnPrimaryText: { color: colors.white, fontWeight: '700', fontSize: 12 },
  btnSecondary: { backgroundColor: colors.navy },
  btnSecondaryText: { color: colors.white, fontWeight: '700', fontSize: 12 },
  btnOutline: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btnOutlineText: { color: colors.navy, fontWeight: '700', fontSize: 12 },
  statusRowCompact: { flexDirection: 'row', gap: 6, marginBottom: 0 },
  techniqueBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#ede9fe',
    borderRadius: radius.md,
    padding: 8,
    minHeight: 44,
  },
  techniqueText: { flex: 1, fontSize: 11, fontWeight: '600', color: colors.navy, lineHeight: 14 },
  answerBox: {
    flex: 1,
    backgroundColor: '#dcfce7',
    borderRadius: radius.md,
    padding: 8,
    justifyContent: 'center',
    minHeight: 44,
  },
  answerText: { fontSize: 12, fontWeight: '600', color: colors.navy },
  answerNum: { fontWeight: '800', color: colors.emerald },
  stepsScroll: { flex: 1, minHeight: 0 },
  stepsScrollContent: { paddingBottom: spacing.sm },
  stepsEmpty: {
    fontSize: 11,
    color: colors.textMuted,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: spacing.md,
    lineHeight: 16,
  },
  stepRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 8,
    backgroundColor: colors.surface,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 4,
    borderLeftColor: colors.emerald,
  },
  stepBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.navy,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.white,
  },
  stepLineText: {
    flex: 1,
    fontSize: 11,
    color: colors.navy,
    lineHeight: 15,
    fontWeight: '500',
  },
});
