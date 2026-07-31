import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { fetchAbacusPracticeResults } from '@/src/lib/abacus/portal';
import type { AbacusPracticeResult } from '@/src/lib/abacus/types';
import {
  formatAbacusResultMeta,
  formatPracticeMode,
  formatResultDate,
  scorePercent,
} from '@/src/lib/abacus/practice-utils';
import { isFromAccountParam } from '@/src/lib/account-navigation';
import { lmsAbacusHubPath } from '@/src/lib/abacus-navigation';
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

type Role = 'student' | 'teacher';

type Props = {
  role: Role;
};

function practiceHrefForMode(role: Role, mode: string): string {
  const prefix = role === 'teacher' ? '/teacher/abacus/practice' : '/student/abacus/practice';
  if (mode === 'physical-practice') return `${prefix}/physical`;
  if (mode === 'assessment' && role === 'student') return `${prefix}/assessment`;
  return `${prefix}/digital`;
}

function actionLabelForMode(mode: string): string {
  if (mode === 'assessment') return 'Take again';
  return 'Practice again';
}

export function LmsAbacusPracticeResultsScreen({ role }: Props) {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromAccount = isFromAccountParam(from);
  const { colors: c } = useAppAppearance();
  const [results, setResults] = useState<AbacusPracticeResult[]>([]);
  const [loading, setLoading] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      setLoading(true);
      void fetchAbacusPracticeResults()
        .then((rows) => {
          if (cancelled) return;
          const own = (Array.isArray(rows) ? rows : []).filter((row) => !row.studentId && !row.studentName);
          setResults(own);
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  const backHref = (
    fromAccount
      ? role === 'teacher'
        ? '/teacher/profile'
        : '/student/profile'
      : role === 'teacher'
        ? '/teacher/abacus/practice'
        : '/student/abacus/practice'
  ) as Href;
  const backLabel = fromAccount ? 'Back to Account' : 'Back to Practice';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable
          style={styles.backRow}
          onPress={() => router.push(backHref)}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
        >
          <Ionicons name="chevron-back" size={22} color={c.accent} />
          <Text style={[styles.backText, { color: c.accent }]}>{backLabel}</Text>
        </Pressable>

        <View style={styles.header}>
          <Text style={[styles.eyebrow, { color: c.accent }]}>Abacus</Text>
          <Text style={[styles.title, { color: c.text }]}>My results</Text>
          <Text style={[styles.lead, { color: c.textMuted }]}>
            Scores from practice and assessment sessions you completed on this account.
          </Text>
        </View>

        <View style={[styles.resultsBox, { backgroundColor: c.surface, borderColor: c.border }]}>
          {loading ? (
            <Text style={[styles.resultsEmpty, { color: c.textMuted }]}>Loading results…</Text>
          ) : !results.length ? (
            <Text style={[styles.resultsEmpty, { color: c.textMuted }]}>
              No results yet. Finish a practice session to see scores here.
            </Text>
          ) : (
            results.map((r, index) => {
              const againHref = practiceHrefForMode(role, r.mode);
              const againLabel = actionLabelForMode(r.mode);
              return (
                <View
                  key={r.id}
                  style={[
                    styles.resultRow,
                    index < results.length - 1 && {
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: c.border,
                    },
                  ]}
                >
                  <View style={styles.resultBody}>
                    <View style={styles.resultTop}>
                      <Text
                        style={[styles.resultMode, { color: c.accent }]}
                        numberOfLines={2}
                      >
                        {formatPracticeMode(r.mode)}
                      </Text>
                      <Text style={[styles.resultScore, { color: c.text }]}>
                        {r.score}/{r.total} ({scorePercent(r.score, r.total)}%)
                      </Text>
                    </View>
                    <Text style={[styles.resultMeta, { color: c.textMuted }]}>
                      {formatAbacusResultMeta(r.category, r.level_name)}
                    </Text>
                    <Text style={[styles.resultDate, { color: c.textMuted }]}>
                      {formatResultDate(r.created_at)}
                    </Text>
                  </View>
                  <Pressable
                    style={[styles.resultBtn, { backgroundColor: c.accent }]}
                    onPress={() => router.push(againHref as Href)}
                    accessibilityRole="button"
                    accessibilityLabel={againLabel}
                  >
                    <Text style={[styles.resultBtnText, { color: c.accentOnAccent }]}>
                      {againLabel}
                    </Text>
                  </Pressable>
                </View>
              );
            })
          )}
        </View>

        <Pressable
          style={styles.hubLink}
          onPress={() =>
            router.replace(
              (fromAccount
                ? role === 'teacher'
                  ? '/teacher/profile'
                  : '/student/profile'
                : lmsAbacusHubPath(role)) as Href,
            )
          }
          accessibilityRole="button"
        >
          <Text style={[styles.hubLinkText, { color: c.accent }]}>
            {fromAccount ? 'Back to Account' : 'Back to Abacus'}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingBottom: spacing.xl },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 15, fontWeight: '600' },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: { fontSize: 26, fontWeight: '800', marginTop: 4 },
  lead: { fontSize: 14, marginTop: 8, lineHeight: 20 },
  resultsBox: {
    marginTop: spacing.sm,
    marginHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  resultsEmpty: { fontSize: 13, textAlign: 'center', paddingVertical: spacing.lg, paddingHorizontal: spacing.md },
  resultRow: {
    padding: spacing.md,
    gap: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
  },
  resultBody: { flex: 1, minWidth: 0, gap: 4 },
  resultTop: {
    alignItems: 'flex-start',
    gap: 4,
  },
  resultMode: {
    width: '100%',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
    textTransform: 'uppercase',
  },
  resultScore: { fontSize: 16, fontWeight: '800' },
  resultMeta: { fontSize: 13 },
  resultDate: { fontSize: 11 },
  resultBtn: {
    flexShrink: 0,
    alignSelf: 'center',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  resultBtnText: { fontSize: 13, fontWeight: '700' },
  hubLink: {
    alignSelf: 'center',
    marginTop: spacing.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  hubLinkText: { fontSize: 14, fontWeight: '600' },
});
