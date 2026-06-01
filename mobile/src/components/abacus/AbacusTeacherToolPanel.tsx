import { useCallback, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { InteractiveSoroban } from '@/src/components/abacus/InteractiveSoroban';
import {
  applyTeacherStep,
  buildTeacherSteps,
  calculateTeacherExpression,
  emptyTeacherRods,
  formatBoardValue,
  type TeacherSolveStep,
} from '@/src/lib/abacus/teacher-tool-solver';
import type { AbacusPortalProfile } from '@/src/lib/abacus/types';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  profile: AbacusPortalProfile;
};

const EXAMPLE_TIPS = ['125+47', '200-38', '15*4', '84/7'];

export function AbacusTeacherToolPanel({ profile: _profile }: Props) {
  const { width: screenW } = useWindowDimensions();
  const [sorobanPaneW, setSorobanPaneW] = useState(0);
  const sorobanWidth = sorobanPaneW > 0 ? sorobanPaneW : screenW - spacing.md * 2;

  const [question, setQuestion] = useState('');
  const [rods, setRods] = useState(emptyTeacherRods);
  const [steps, setSteps] = useState<TeacherSolveStep[]>([]);
  const [stepIndex, setStepIndex] = useState(0);
  const [sessionReady, setSessionReady] = useState(false);
  const [technique, setTechnique] = useState('Ready');
  const [answer, setAnswer] = useState('0');
  const [error, setError] = useState('');
  const [stepLines, setStepLines] = useState<string[]>([]);
  const [highlightRod, setHighlightRod] = useState<number | null>(null);

  const boardValue = useMemo(() => formatBoardValue(rods), [rods]);

  const beginSession = useCallback(
    (raw: string, showAnswerNow: boolean): TeacherSolveStep[] | null => {
      const trimmed = raw.trim();
      if (!trimmed) {
        setError('Enter a question first');
        return null;
      }

      const { steps: built, answer: computed, error: buildError, warning } = buildTeacherSteps(trimmed);
      if (buildError) {
        setError(buildError);
        return null;
      }

      setError(warning || '');
      setSteps(built);
      setStepIndex(0);
      setStepLines([]);
      setHighlightRod(null);
      setRods(emptyTeacherRods());
      setTechnique('Ready');
      setSessionReady(true);
      if (showAnswerNow && computed != null) setAnswer(String(computed));
      return built;
    },
    [],
  );

  const showAnswer = () => {
    beginSession(question, true);
  };

  const nextStep = () => {
    if (stepIndex >= steps.length && steps.length > 0) {
      setTechnique('Finished');
      const ans = calculateTeacherExpression(question);
      if (ans != null) setAnswer(String(ans));
      return;
    }

    let activeSteps = steps;
    let idx = stepIndex;

    if (!sessionReady || activeSteps.length === 0) {
      const built = beginSession(question, false);
      if (!built) return;
      activeSteps = built;
      idx = 0;
      const ans = calculateTeacherExpression(question);
      if (ans != null) setAnswer(String(ans));
    }

    if (idx >= activeSteps.length) return;

    const step = activeSteps[idx];
    setStepLines((prev) => [...prev, step.text]);

    if (step.type === 'info') {
      setTechnique(step.tech);
      setHighlightRod(null);
      setStepIndex(idx + 1);
      return;
    }

    setHighlightRod(step.rod);
    setTechnique(
      `Technique : ${step.tech}\nStep : ${step.type === 'add' ? '+' : '-'} ${step.value}`,
    );
    setRods((prev) => applyTeacherStep(prev, step));
    setStepIndex(idx + 1);
  };

  const clearQuestion = () => {
    setQuestion('');
    setError('');
    setSteps([]);
    setStepIndex(0);
    setSessionReady(false);
    setTechnique('Ready');
    setAnswer('0');
    setStepLines([]);
    setHighlightRod(null);
    setRods(emptyTeacherRods());
  };

  const resetBoard = () => {
    setHighlightRod(null);
    setRods(emptyTeacherRods());
  };

  const applyTip = (tip: string) => {
    setQuestion(tip);
    setError('');
    setSteps([]);
    setStepIndex(0);
    setSessionReady(false);
    setStepLines([]);
    setHighlightRod(null);
    setTechnique('Ready');
  };

  const onSorobanWrapLayout = (e: LayoutChangeEvent) => {
    const { width } = e.nativeEvent.layout;
    if (width > 0) setSorobanPaneW(width);
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <PremiumHeader
        title="Teacher Tool"
        subtitle="Demonstrate problems live with the interactive soroban"
        badge="Classroom demo"
      />

      <View style={styles.tipsRow}>
        {EXAMPLE_TIPS.map((tip) => (
          <Pressable key={tip} style={styles.tipChip} onPress={() => applyTip(tip)}>
            <Text style={styles.tipText}>{tip}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.cardHead}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="calculator-outline" size={16} color={colors.navy} />
            <Text style={styles.cardTitle}>Interactive Soroban</Text>
          </View>
          <Pressable style={styles.ghostBtn} onPress={resetBoard}>
            <Ionicons name="refresh-outline" size={14} color={colors.navy} />
            <Text style={styles.ghostBtnText}>Reset board</Text>
          </Pressable>
        </View>

        <View style={styles.sorobanWrap} onLayout={onSorobanWrapLayout}>
          <InteractiveSoroban
            variant="portrait"
            layoutWidth={sorobanWidth}
            rods={rods}
            onRodsChange={setRods}
            highlightRodIndex={highlightRod}
            hideFooter
            hideTitle
            embedded
          />
        </View>

        <View style={styles.boardValueBox}>
          <Text style={styles.boardValueText}>
            Board value: <Text style={styles.boardValueNum}>{boardValue}</Text>
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeadRow}>
          <Text style={styles.cardTitle}>Write your question</Text>
          <Text style={styles.cardHintInline}>Use + − × ÷ or words</Text>
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <TextInput
          style={styles.textarea}
          value={question}
          onChangeText={setQuestion}
          placeholder="e.g. 125 + 47  or  50 times 3"
          placeholderTextColor={colors.textMuted}
          multiline
          textAlignVertical="top"
        />

        <View style={styles.actions}>
          <Pressable style={[styles.btn, styles.btnPrimary]} onPress={showAnswer}>
            <Text style={styles.btnPrimaryText}>Show answer</Text>
          </Pressable>
          <Pressable style={[styles.btn, styles.btnSecondary]} onPress={nextStep}>
            <Text style={styles.btnSecondaryText}>Next step</Text>
          </Pressable>
          <Pressable style={[styles.btn, styles.btnOutline]} onPress={clearQuestion}>
            <Text style={styles.btnOutlineText}>Clear</Text>
          </Pressable>
        </View>

        <View style={styles.statusRow}>
          <View style={styles.techniqueBox}>
            <Ionicons name="bulb-outline" size={14} color={colors.navy} />
            <Text style={styles.techniqueText}>{technique}</Text>
          </View>
          <View style={styles.answerBox}>
            <Text style={styles.answerText}>
              Answer: <Text style={styles.answerNum}>{answer}</Text>
            </Text>
          </View>
        </View>
      </View>

      <View style={styles.card}>
        <View style={styles.cardHeadStack}>
          <Text style={styles.cardTitle}>Step-by-step solution</Text>
          <Text style={styles.cardHint}>Tap Show answer, then Next step</Text>
        </View>
        {stepLines.length ? (
          stepLines.map((line, i) => (
            <Text key={`${i}-${line.slice(0, 12)}`} style={styles.stepLine}>
              {line}
            </Text>
          ))
        ) : (
          <Text style={styles.stepsEmpty}>Steps will appear here as you tap Next step.</Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 40 },
  tipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  tipChip: {
    backgroundColor: 'rgba(11,31,58,0.06)',
    borderRadius: radius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.navy,
    fontFamily: 'monospace',
  },
  card: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    paddingBottom: spacing.sm,
  },
  cardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  cardHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    gap: spacing.sm,
  },
  cardHeadStack: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  cardHint: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  cardHintInline: { fontSize: 11, color: colors.textMuted, flexShrink: 1, textAlign: 'right' },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
  },
  ghostBtnText: { fontSize: 12, fontWeight: '600', color: colors.navy },
  sorobanWrap: {
    width: '100%',
    alignSelf: 'stretch',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  boardValueBox: {
    marginHorizontal: spacing.sm,
    marginTop: spacing.xs,
    marginLeft: spacing.sm - 2,
    backgroundColor: colors.abacus.valueBox,
    borderRadius: radius.lg,
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    alignSelf: 'stretch',
  },
  boardValueText: { fontSize: 15, fontWeight: '600', color: colors.navy },
  boardValueNum: { fontWeight: '800', color: colors.emerald },
  error: {
    color: colors.danger,
    fontSize: 12,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  textarea: {
    minHeight: 88,
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: '#f8fafc',
    padding: 12,
    fontSize: 15,
    color: colors.text,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  btn: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 96,
    paddingHorizontal: 10,
    paddingVertical: 11,
    borderRadius: radius.md,
    alignItems: 'center',
  },
  btnPrimary: { backgroundColor: colors.emerald },
  btnPrimaryText: { color: colors.white, fontWeight: '700', fontSize: 13 },
  btnSecondary: { backgroundColor: colors.navy },
  btnSecondaryText: { color: colors.white, fontWeight: '700', fontSize: 13 },
  btnOutline: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  btnOutlineText: { color: colors.navy, fontWeight: '700', fontSize: 13 },
  statusRow: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  techniqueBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    backgroundColor: '#ede9fe',
    borderRadius: radius.md,
    padding: 10,
    minHeight: 52,
  },
  techniqueText: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.navy, lineHeight: 16 },
  answerBox: {
    flex: 1,
    backgroundColor: '#dcfce7',
    borderRadius: radius.md,
    padding: 10,
    justifyContent: 'center',
    minHeight: 52,
  },
  answerText: { fontSize: 13, fontWeight: '600', color: colors.navy },
  answerNum: { fontWeight: '800', color: colors.emerald },
  stepsEmpty: {
    marginHorizontal: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    fontSize: 13,
    color: colors.textMuted,
    fontStyle: 'italic',
  },
  stepLine: {
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    fontSize: 12,
    color: colors.text,
    lineHeight: 18,
    backgroundColor: '#f8fafc',
    padding: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
});
