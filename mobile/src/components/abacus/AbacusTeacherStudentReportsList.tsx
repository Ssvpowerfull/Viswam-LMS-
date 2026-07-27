import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatPracticeMode,
  formatResultDate,
} from '@/src/lib/abacus/practice-utils';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';
import { colors, radius, spacing } from '@/src/theme';
import type { AbacusPortalProfile } from '@/src/lib/abacus/types';

export type AbacusTeacherStudentRow = NonNullable<AbacusPortalProfile['students']>[number];

type Props = {
  students: AbacusTeacherStudentRow[];
  emptyMessage: string;
  /** Auto-open the first student who has results (reports screen). */
  autoExpandFirstWithResults?: boolean;
  header?: ReactNode;
};

function latestLabel(s: AbacusTeacherStudentRow) {
  const p = s.practice;
  if (!p || p.latestScore == null || p.latestTotal == null) return 'No attempts yet';
  return `${p.latestScore}/${p.latestTotal}${p.latestMode ? ` · ${formatPracticeMode(p.latestMode)}` : ''}`;
}

/** Shared teacher student list with expandable practice / assessment reports. */
export function AbacusTeacherStudentReportsList({
  students,
  emptyMessage,
  autoExpandFirstWithResults = false,
  header,
}: Props) {
  const tabBarInset = useTabBarBottomInset();
  const scrollRef = useRef<ScrollView>(null);
  const rowOffsets = useRef<Record<string, number>>({});
  const toggleLock = useRef(false);
  const [expandedId, setExpandedId] = useState<string | null>(() => {
    if (!autoExpandFirstWithResults) return null;
    const first = students.find((s) => (s.practice?.results?.length || 0) > 0);
    return first?.id ?? null;
  });

  // One-time auto-expand after profile loads (students may be empty on first paint).
  const didAutoExpand = useRef(Boolean(expandedId));
  useEffect(() => {
    if (!autoExpandFirstWithResults || didAutoExpand.current || !students.length) return;
    const first = students.find((s) => (s.practice?.results?.length || 0) > 0);
    if (!first?.id) return;
    didAutoExpand.current = true;
    setExpandedId(first.id);
  }, [autoExpandFirstWithResults, students]);

  const toggle = useCallback((id: string) => {
    if (!id || toggleLock.current) return;
    toggleLock.current = true;
    didAutoExpand.current = true;

    setExpandedId((prev) => {
      const closing = prev != null && String(prev) === String(id);
      const next = closing ? null : id;
      if (!closing) {
        requestAnimationFrame(() => {
          const y = rowOffsets.current[id];
          if (typeof y === 'number') {
            scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });
          }
        });
      }
      return next;
    });

    // Prevent double-press (row + icon) from immediately re-opening.
    setTimeout(() => {
      toggleLock.current = false;
    }, 350);
  }, []);

  const onRowLayout = useCallback((id: string, e: LayoutChangeEvent) => {
    rowOffsets.current[id] = e.nativeEvent.layout.y;
  }, []);

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(48, tabBarInset + 32) }]}
      keyboardShouldPersistTaps="handled"
    >
      {header}
      {!students.length ? (
        <Text style={styles.empty}>{emptyMessage}</Text>
      ) : (
        students.map((s, index) => {
          const rowKey = s.id || s.email || `student-${index}`;
          const open = expandedId != null && String(expandedId) === String(s.id);
          const results = s.practice?.results || [];
          return (
            <View key={rowKey} style={styles.row} onLayout={(e) => onRowLayout(s.id, e)}>
              <View style={styles.rowTop}>
                <View style={styles.rowMain}>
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
                </View>
                <Pressable
                  style={[styles.reportBtn, open && styles.reportBtnOpen]}
                  onPress={() => toggle(s.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={open ? 'Hide report' : 'View report'}
                  hitSlop={8}
                >
                  <Ionicons
                    name={open ? 'chevron-up' : 'clipboard-outline'}
                    size={22}
                    color={open ? '#92400e' : '#b45309'}
                  />
                </Pressable>
              </View>
              {open ? (
                <Pressable
                  style={styles.results}
                  onPress={() => toggle(s.id)}
                  accessibilityRole="button"
                  accessibilityLabel="Hide report"
                >
                  <Text style={styles.resultsTitle}>Practice & assessment report</Text>
                  {!results.length ? (
                    <Text style={styles.emptyResults}>No practice results yet.</Text>
                  ) : (
                    results.map((r, rIndex) => (
                      <View key={r.id || `${rowKey}-result-${rIndex}`} style={styles.resultCard}>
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
                </Pressable>
              ) : null}
            </View>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.md },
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
