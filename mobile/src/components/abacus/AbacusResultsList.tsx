import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from "expo-router/react-navigation";
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import type { AbacusPortalRole } from '@/src/components/abacus/AbacusModeTopNav';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { fetchAbacusPracticeResults } from '@/src/lib/abacus/portal';
import {
  formatAbacusResultMeta,
  formatPracticeMode,
  formatResultDate,
  scorePercent,
} from '@/src/lib/abacus/practice-utils';
import type { AbacusPracticeResult } from '@/src/lib/abacus/types';
import { isFromAccountParam } from '@/src/lib/account-navigation';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  title?: string;
  subtitle?: string;
  badge?: string;
  portalRole?: AbacusPortalRole;
};

export function AbacusResultsList({
  title = 'My results',
  subtitle,
  badge = 'Abacus',
  portalRole = 'student',
}: Props) {
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const fromAccount = isFromAccountParam(from);
  const { profile } = useAbacusPortal();
  const schoolLine = subtitle || profile?.school?.name || 'Practice and assessment history';
  const [loading, setLoading] = useState(true);
  const [results, setResults] = useState<AbacusPracticeResult[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setResults(await fetchAbacusPracticeResults());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load results');
      setResults([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  if (loading) return <LoadingView label="Loading results…" />;

  const accountHref =
    portalRole === 'teacher' ? '/abacus/teacher/profile' : '/abacus/student/profile';

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <AbacusPortalHeader
        portalRole={portalRole}
        title={title}
        subtitle={schoolLine}
        badge={badge}
        showModeNav={!fromAccount}
        onBack={
          fromAccount ? () => router.replace(accountHref as '/') : undefined
        }
      />
      <View style={styles.body}>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        {!results.length ? (
          <Text style={styles.empty}>No attempts yet. Complete a practice or assessment session.</Text>
        ) : (
          results.map((r) => (
            <View key={r.id} style={styles.row}>
              <View style={styles.rowTop}>
                <Text style={styles.mode}>{formatPracticeMode(r.mode)}</Text>
                <Text style={styles.score}>
                  {r.score}/{r.total} ({scorePercent(r.score, r.total)}%)
                </Text>
              </View>
              <Text style={styles.meta}>
                {formatAbacusResultMeta(r.category, r.level_name)}
              </Text>
              <Text style={styles.date}>{formatResultDate(r.created_at)}</Text>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 40 },
  body: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
  error: { color: colors.danger, marginBottom: spacing.sm },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  mode: { fontWeight: '700', color: colors.text, fontSize: 15 },
  score: { fontWeight: '700', color: colors.emerald, fontSize: 14 },
  meta: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  date: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
});
