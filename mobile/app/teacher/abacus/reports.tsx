import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { useAuth } from '@/src/lib/auth';
import { showTeacherLmsAbacusFeatures } from '@/src/lib/product-access';
import {
  formatPracticeMode,
  formatResultDate,
} from '@/src/lib/abacus/practice-utils';
import { colors, radius, spacing } from '@/src/theme';
import type { AbacusPortalProfile } from '@/src/lib/abacus/types';

type StudentRow = NonNullable<AbacusPortalProfile['students']>[number];

function latestLabel(s: StudentRow) {
  const p = s.practice;
  if (!p || p.latestScore == null || p.latestTotal == null) return 'No attempts yet';
  return `${p.latestScore}/${p.latestTotal}${p.latestMode ? ` · ${formatPracticeMode(p.latestMode)}` : ''}`;
}

export default function TeacherLmsAbacusReports() {
  const router = useRouter();
  const { user } = useAuth();
  const { loading, profile, error } = useAbacusPortal({ role: 'teacher' });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const students = profile?.students ?? [];

  useEffect(() => {
    if (expandedId || !students.length) return;
    const first = students.find((s) => (s.practice?.results?.length || 0) > 0);
    if (first) setExpandedId(first.id);
  }, [students, expandedId]);

  if (!showTeacherLmsAbacusFeatures(user)) {
    return <Redirect href="/teacher/learning-paths" />;
  }

  if (loading) return <LoadingView label="Loading reports…" />;

  if (error || !profile) {
    return (
      <SafeAreaView style={styles.errorWrap} edges={['top']}>
        <Text style={styles.error}>{error || 'Could not load reports'}</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable
          style={styles.backRow}
          onPress={() => router.push('/teacher/abacus')}
          accessibilityRole="button"
        >
          <Ionicons name="chevron-back" size={22} color={colors.accent} />
          <Text style={styles.backText}>Back to Abacus</Text>
        </Pressable>
        <Text style={styles.eyebrow}>Abacus</Text>
        <Text style={styles.title}>Student reports</Text>
        <Text style={styles.sub}>
          Tap the report icon on a student to open practice and assessment scores.
        </Text>

        {!students.length ? (
          <Text style={styles.empty}>
            Ask school admin to assign students to you (Teachers → Students).
          </Text>
        ) : (
          students.map((s) => {
            const open = expandedId === s.id;
            const results = s.practice?.results || [];
            return (
              <View key={s.id} style={styles.row}>
                <View style={styles.rowTop}>
                  <Pressable
                    style={styles.rowMain}
                    onPress={() => setExpandedId(open ? null : s.id)}
                  >
                    <Text style={styles.name}>{s.fullName}</Text>
                    <Text style={styles.email}>{s.username || s.email}</Text>
                    <Text style={styles.badge}>
                      {s.className ? `Class ${s.className} · ` : ''}
                      {s.category} · {s.level}
                    </Text>
                    <Text style={styles.stats}>
                      {s.practice?.totalAttempts ?? 0} attempts · avg {s.practice?.avgScore ?? 0}% ·{' '}
                      {latestLabel(s)}
                    </Text>
                  </Pressable>
                  <Pressable
                    style={[styles.reportBtn, open && styles.reportBtnOpen]}
                    onPress={() => setExpandedId(open ? null : s.id)}
                    accessibilityRole="button"
                    accessibilityLabel={open ? 'Hide report' : 'View report'}
                  >
                    <Ionicons
                      name="clipboard-outline"
                      size={22}
                      color={open ? '#92400e' : '#b45309'}
                    />
                  </Pressable>
                </View>
                {open ? (
                  <View style={styles.results}>
                    <Text style={styles.resultsTitle}>Practice & assessment report</Text>
                    {!results.length ? (
                      <Text style={styles.emptyResults}>No practice results yet.</Text>
                    ) : (
                      results.map((r) => (
                        <View key={r.id} style={styles.resultCard}>
                          <Text style={styles.resultScore}>
                            {r.score} / {r.total}
                          </Text>
                          <Text style={styles.resultMeta}>
                            {formatPracticeMode(r.mode)} · {r.category} · {r.level_name}
                          </Text>
                          <Text style={styles.resultDate}>{formatResultDate(r.created_at)}</Text>
                        </View>
                      ))
                    )}
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32, paddingHorizontal: spacing.md },
  errorWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  error: { color: colors.danger },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 15, fontWeight: '600', color: colors.accent },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.emerald,
    marginTop: spacing.sm,
  },
  title: { fontSize: 26, fontWeight: '800', color: colors.text, marginTop: 4 },
  sub: { fontSize: 13, color: colors.textMuted, marginTop: 4, marginBottom: spacing.md },
  empty: { textAlign: 'center', color: colors.textMuted, padding: spacing.xl },
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 8,
  },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rowMain: { flex: 1, minWidth: 0 },
  name: { fontWeight: '700', color: colors.text, fontSize: 15 },
  email: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  badge: { fontSize: 11, color: colors.emerald, fontWeight: '600', marginTop: 4 },
  stats: { fontSize: 11, color: colors.textMuted, marginTop: 6 },
  reportBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fcd34d',
  },
  reportBtnOpen: { backgroundColor: '#fde68a', borderColor: '#f59e0b' },
  results: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  resultsTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.textMuted,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  emptyResults: { fontSize: 13, color: colors.textMuted },
  resultCard: {
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    padding: 10,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resultScore: { fontWeight: '800', color: colors.text, fontSize: 14 },
  resultMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  resultDate: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
});
