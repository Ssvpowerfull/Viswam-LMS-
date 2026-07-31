import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatPracticeMode,
  formatResultDate,
} from '@/src/lib/abacus/practice-utils';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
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
  const { colors: c, isDark } = useAppAppearance();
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

  const reportBtnBg = isDark ? c.accentMuted : '#fffbeb';
  const reportBtnBorder = isDark ? c.chipActiveBorder : '#fcd34d';
  const reportBtnOpenBg = isDark ? c.chipActiveBg : '#fde68a';
  const reportBtnOpenBorder = isDark ? c.accent : '#f59e0b';
  const reportIconColor = isDark ? c.accent : '#b45309';
  const reportIconOpenColor = isDark ? c.chipActiveText : '#92400e';

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(48, tabBarInset + 32) }]}
      keyboardShouldPersistTaps="handled"
    >
      {header}
      {!students.length ? (
        <Text style={[styles.empty, { color: c.textMuted }]}>{emptyMessage}</Text>
      ) : (
        students.map((s, index) => {
          const rowKey = s.id || s.email || `student-${index}`;
          const open = expandedId != null && String(expandedId) === String(s.id);
          const results = s.practice?.results || [];
          return (
            <View
              key={rowKey}
              style={[
                styles.row,
                { backgroundColor: c.surface, borderColor: c.border },
              ]}
              onLayout={(e) => onRowLayout(s.id, e)}
            >
              <View style={styles.rowTop}>
                <View style={styles.rowMain}>
                  <Text style={[styles.name, { color: c.text }]}>{s.fullName}</Text>
                  <Text style={[styles.email, { color: c.textMuted }]}>
                    {s.username || s.email}
                  </Text>
                  <Text style={[styles.badge, { color: c.accent }]}>
                    {s.className ? `Class ${s.className} · ` : ''}
                    {s.category} · {s.level}
                  </Text>
                  <Text style={[styles.stats, { color: c.textMuted }]}>
                    {s.practice?.totalAttempts ?? 0} attempts · avg {s.practice?.avgScore ?? 0}% ·{' '}
                    {latestLabel(s)}
                  </Text>
                </View>
                <Pressable
                  style={[
                    styles.reportBtn,
                    {
                      backgroundColor: open ? reportBtnOpenBg : reportBtnBg,
                      borderColor: open ? reportBtnOpenBorder : reportBtnBorder,
                    },
                  ]}
                  onPress={() => toggle(s.id)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={open ? 'Hide report' : 'View report'}
                  hitSlop={8}
                >
                  <Ionicons
                    name={open ? 'chevron-up' : 'clipboard-outline'}
                    size={22}
                    color={open ? reportIconOpenColor : reportIconColor}
                  />
                </Pressable>
              </View>
              {open ? (
                <Pressable
                  style={[styles.results, { borderTopColor: c.border }]}
                  onPress={() => toggle(s.id)}
                  accessibilityRole="button"
                  accessibilityLabel="Hide report"
                >
                  <Text style={[styles.resultsTitle, { color: c.textMuted }]}>
                    Practice & assessment report
                  </Text>
                  {!results.length ? (
                    <Text style={[styles.emptyResults, { color: c.textMuted }]}>
                      No practice results yet.
                    </Text>
                  ) : (
                    results.map((r, rIndex) => (
                      <View
                        key={r.id || `${rowKey}-result-${rIndex}`}
                        style={[
                          styles.resultCard,
                          {
                            backgroundColor: c.bg,
                            borderColor: c.border,
                          },
                        ]}
                      >
                        <Text style={[styles.resultScore, { color: c.text }]}>
                          {r.score} / {r.total}
                        </Text>
                        <Text style={[styles.resultMeta, { color: c.textMuted }]}>
                          {formatPracticeMode(r.mode)} · {r.category} · {r.level_name}
                        </Text>
                        <Text style={[styles.resultDate, { color: c.textMuted }]}>
                          {formatResultDate(r.created_at)}
                        </Text>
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
  empty: { textAlign: 'center', padding: spacing.xl },
  row: {
    borderRadius: radius.md,
    padding: spacing.md,
    borderWidth: 1,
    marginBottom: 8,
  },
  rowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  rowMain: { flex: 1, minWidth: 0 },
  name: { fontWeight: '700', fontSize: 15 },
  email: { fontSize: 12, marginTop: 4 },
  badge: { fontSize: 11, fontWeight: '600', marginTop: 4 },
  stats: { fontSize: 11, marginTop: 6 },
  reportBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  results: { marginTop: 10, paddingTop: 10, borderTopWidth: 1 },
  resultsTitle: {
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  emptyResults: { fontSize: 13 },
  resultCard: {
    borderRadius: radius.sm,
    padding: 10,
    marginBottom: 6,
    borderWidth: 1,
  },
  resultScore: { fontWeight: '800', fontSize: 14 },
  resultMeta: { fontSize: 12, marginTop: 2 },
  resultDate: { fontSize: 11, marginTop: 2 },
});
