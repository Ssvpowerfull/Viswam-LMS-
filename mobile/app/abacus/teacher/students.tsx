import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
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

export default function AbacusTeacherStudents() {
  const { loading, profile, error } = useAbacusPortal();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  if (loading) return <LoadingView label="Loading students…" />;
  if (error || !profile) {
    return (
      <View style={styles.errorWrap}>
        <Text style={styles.error}>{error || 'Could not load students'}</Text>
      </View>
    );
  }

  const students = profile.students ?? [];
  const isSchoolLogin = profile.user.isSchoolLogin === true;

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <PremiumHeader
        title={isSchoolLogin ? 'School students' : 'My students'}
        subtitle={
          isSchoolLogin
            ? profile.school?.name || 'All students at your school'
            : `${students.length} assigned — tap report icon for scores`
        }
        badge={isSchoolLogin ? 'Abacus School' : 'Abacus Teacher'}
      />
      <View style={styles.body}>
        {!students.length ? (
          <Text style={styles.empty}>
            {isSchoolLogin
              ? 'No students at this school yet.'
              : 'Ask school admin to assign students to you (Teachers → Students).'}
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
                      {s.className ? `Class ${s.className}` : s.level} · {s.category}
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
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: 32 },
  errorWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  error: { color: colors.danger },
  body: { paddingHorizontal: spacing.md, paddingTop: spacing.md },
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
