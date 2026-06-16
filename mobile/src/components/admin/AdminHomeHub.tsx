import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LoadingView } from '@/src/components/LoadingView';
import { DsText, useTheme } from '@/src/design-system';
import { apiFetch } from '@/src/lib/api';
import { useAuth } from '@/src/lib/auth';
import {
  fetchAdminCalendarEvents,
  fetchAdminProductWorkspace,
  fetchAdminTeachers,
  buildSchoolAdminProductScope,
  formatEventDate,
  upcomingAdminEvents,
  type AdminCalendarEvent,
  type AdminTeacherRow,
} from '@/src/lib/admin-api';
import {
  teacherClassOptionsFromScope,
  type TeacherProductScope,
} from '@/src/lib/teacher-api';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import { Colors } from '@/constants/Colors';
import { layout, spacing } from '@/src/design-system/tokens/spacing';

type DashboardStats = {
  totalStudents?: number;
  totalTeachers?: number;
  totalClasses?: number;
  totalExams?: number;
};

const EVENT_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  exam: 'document-text-outline',
  holiday: 'sunny-outline',
  custom: 'calendar-outline',
  admin_event: 'megaphone-outline',
};

export function AdminHomeHub() {
  const router = useRouter();
  const { theme } = useTheme();
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>({});
  const [events, setEvents] = useState<AdminCalendarEvent[]>([]);
  const [teachers, setTeachers] = useState<AdminTeacherRow[]>([]);
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(null);
  const [classCount, setClassCount] = useState(0);
  const [teachersMenuOpen, setTeachersMenuOpen] = useState(false);

  const load = useCallback(async () => {
    const [statsRes, calendarRows, teacherRows, workspace] = await Promise.all([
      apiFetch<{ data?: DashboardStats }>('/api/admin/dashboard/stats'),
      fetchAdminCalendarEvents(),
      fetchAdminTeachers(),
      fetchAdminProductWorkspace(),
    ]);
    const body = statsRes.data as { data?: DashboardStats };
    setStats(body?.data ?? {});
    setEvents(upcomingAdminEvents(calendarRows));
    setTeachers(teacherRows);
    setProductScope(buildSchoolAdminProductScope(workspace));
    setClassCount(workspace?.classes?.length ?? body?.data?.totalClasses ?? 0);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <LoadingView label="Loading dashboard…" />;

  const productCount = productScope?.products?.length ?? 0;
  const schoolName =
    String(user?.schoolName || '').trim() ||
    String(user?.fullName || '').trim() ||
    'School';

  const cards = [
    { label: 'Students', value: stats.totalStudents ?? 0, icon: 'people-outline' as const },
    { label: 'Teachers', value: stats.totalTeachers ?? 0, icon: 'school-outline' as const },
    { label: 'Classes', value: classCount || (stats.totalClasses ?? 0), icon: 'layers-outline' as const },
    { label: 'Products', value: productCount, icon: 'cube-outline' as const },
  ];

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <ViswamLogo size="sm" showCompany={false} style={styles.brandRow} />
        <DsText variant="body" color="primary">
          Welcome, {schoolName}
        </DsText>
        <DsText variant="h1">Dashboard</DsText>
        <DsText variant="body" color="muted" style={styles.sub}>
          School overview
        </DsText>
      </View>

      <View style={styles.grid}>
        {cards.map((c) => (
          <View
            key={c.label}
            style={[styles.stat, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
          >
            <Ionicons name={c.icon} size={22} color={Colors.primary} />
            <DsText variant="h2" style={styles.statValue}>
              {String(c.value)}
            </DsText>
            <DsText variant="caption" color="muted">
              {c.label}
            </DsText>
          </View>
        ))}
      </View>

      <View style={styles.sectionHead}>
        <View style={styles.sectionHeadText}>
          <DsText variant="h3">Assigned products</DsText>
          <DsText variant="caption" color="muted">
            {productCount} licensed book product{productCount === 1 ? '' : 's'} for your school
          </DsText>
        </View>
      </View>

      {productCount === 0 ? (
        <View style={[styles.emptyEvents, { borderColor: theme.colors.border }]}>
          <Ionicons name="cube-outline" size={28} color={theme.colors.textMuted} />
          <DsText variant="body" color="muted" style={styles.emptyText}>
            No book products assigned yet. Contact your platform administrator to configure your
            school license.
          </DsText>
        </View>
      ) : (
        productScope?.products.map((product) => {
          const classNums = teacherClassOptionsFromScope(productScope, product.productCode);
          return (
            <View
              key={product.productCode}
              style={[styles.productCard, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
            >
              <View style={styles.productIcon}>
                <Ionicons name="book-outline" size={22} color={Colors.primary} />
              </View>
              <View style={styles.productBody}>
                <DsText variant="label">{product.productName}</DsText>
                <DsText variant="caption" color="muted">
                  {product.structureType === 'level_based' ? 'Level-based' : 'Class-based'}
                  {classNums.length
                    ? ` · ${classNums.map((n) => (product.structureType === 'level_based' ? `Level ${n}` : `Class ${n}`)).join(', ')}`
                    : ''}
                </DsText>
                {product.slots.some((s) => s.subjects.length) ? (
                  <DsText variant="caption" color="muted" numberOfLines={2}>
                    {product.slots
                      .filter((s) => s.subjects.length)
                      .map((s) => `${s.label}: ${s.subjects.join(', ')}`)
                      .join(' · ')}
                  </DsText>
                ) : null}
              </View>
            </View>
          );
        })
      )}

      <View style={styles.sectionHead}>
        <View style={styles.sectionHeadText}>
          <DsText variant="h3">Teachers</DsText>
          <DsText variant="caption" color="muted">
            {teachers.length} assigned to your school
          </DsText>
        </View>
        {teachers.length > 0 ? (
          <View style={styles.menuWrap}>
            <Pressable
              style={[styles.menuBtn, { borderColor: theme.colors.border, backgroundColor: theme.colors.surface }]}
              onPress={() => setTeachersMenuOpen((open) => !open)}
              hitSlop={8}
              accessibilityLabel="Teachers menu"
            >
              <DsText variant="caption" color="primary" style={styles.menuBtnLabel}>
                View all
              </DsText>
              <Ionicons
                name={teachersMenuOpen ? 'chevron-up' : 'chevron-down'}
                size={14}
                color={Colors.primary}
              />
            </Pressable>
            {teachersMenuOpen ? (
              <View style={[styles.menuDropdown, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
                <Pressable
                  style={styles.menuItem}
                  onPress={() => {
                    setTeachersMenuOpen(false);
                    router.push('/admin/teachers');
                  }}
                >
                  <Ionicons name="people-outline" size={18} color={Colors.primary} />
                  <DsText variant="label">View all teachers</DsText>
                </Pressable>
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {teachers.length === 0 ? (
        <View style={[styles.emptyEvents, { borderColor: theme.colors.border }]}>
          <Ionicons name="school-outline" size={28} color={theme.colors.textMuted} />
          <DsText variant="body" color="muted" style={styles.emptyText}>
            No teachers yet. Add teachers from the web dashboard or ask super admin.
          </DsText>
        </View>
      ) : (
        teachers.slice(0, 8).map((t) => (
          <View
            key={t.id}
            style={[styles.eventRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
          >
            <View style={styles.eventIcon}>
              <Ionicons name="person-outline" size={20} color={Colors.primary} />
            </View>
            <View style={styles.eventBody}>
              <DsText variant="label" numberOfLines={2}>
                {t.fullName || 'Teacher'}
              </DsText>
              <DsText variant="caption" color="muted" numberOfLines={1}>
                {t.email || '—'}
                {t.department ? ` · ${t.department}` : ''}
              </DsText>
            </View>
          </View>
        ))
      )}

      <View style={styles.sectionHead}>
        <DsText variant="h3">Upcoming events</DsText>
        <DsText variant="caption" color="muted">
          Exams & school calendar
        </DsText>
      </View>

      {events.length === 0 ? (
        <View style={[styles.emptyEvents, { borderColor: theme.colors.border }]}>
          <Ionicons name="calendar-outline" size={28} color={theme.colors.textMuted} />
          <DsText variant="body" color="muted" style={styles.emptyText}>
            No upcoming events this month.
          </DsText>
        </View>
      ) : (
        events.map((ev) => {
          const icon = EVENT_ICONS[ev.eventType || ''] || 'calendar-outline';
          return (
            <View
              key={ev.id}
              style={[styles.eventRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
            >
              <View style={styles.eventIcon}>
                <Ionicons name={icon} size={20} color={Colors.accent} />
              </View>
              <View style={styles.eventBody}>
                <DsText variant="label" numberOfLines={2}>
                  {ev.title}
                </DsText>
                <DsText variant="caption" color="muted">
                  {formatEventDate(ev.startDate)}
                  {ev.eventType ? ` · ${ev.eventType.replace(/_/g, ' ')}` : ''}
                </DsText>
              </View>
            </View>
          );
        })
      )}

      <Pressable
        style={[styles.quickRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
        onPress={() => router.push('/admin/periods')}
      >
        <Ionicons name="time-outline" size={22} color={Colors.primary} />
        <DsText variant="label" style={styles.quickLabel}>
          Learning periods
        </DsText>
        <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
      </Pressable>

      <Pressable
        style={[styles.quickRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
        onPress={() => router.push('/admin/learning-paths')}
      >
        <Ionicons name="map-outline" size={22} color={Colors.primary} />
        <DsText variant="label" style={styles.quickLabel}>
          Learning paths
        </DsText>
        <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
      </Pressable>

      <Pressable
        style={[styles.quickRow, { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}
        onPress={() => router.push('/admin/classes')}
      >
        <Ionicons name="layers-outline" size={22} color={Colors.primary} />
        <DsText variant="label" style={styles.quickLabel}>
          Classes
        </DsText>
        <Ionicons name="chevron-forward" size={18} color={theme.colors.textMuted} />
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: {
    paddingHorizontal: layout.screenPadding,
    paddingTop: spacing['4'],
    paddingBottom: spacing['10'],
  },
  header: { marginBottom: spacing['5'] },
  brandRow: { marginBottom: spacing['3'] },
  sub: { marginTop: spacing['1'] },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: spacing['6'],
  },
  stat: {
    width: '47%',
    padding: spacing['4'],
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
  },
  statValue: { fontWeight: '800' },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: spacing['3'],
    gap: 12,
  },
  sectionHeadText: { flex: 1, gap: 2 },
  menuWrap: { position: 'relative', zIndex: 10 },
  menuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  menuBtnLabel: { fontWeight: '700' },
  menuDropdown: {
    position: 'absolute',
    top: '100%',
    right: 0,
    marginTop: 6,
    minWidth: 200,
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 6,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['3'],
  },
  emptyEvents: {
    alignItems: 'center',
    padding: spacing['6'],
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: spacing['5'],
    gap: 8,
  },
  emptyText: { textAlign: 'center' },
  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing['4'],
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  eventIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eventBody: { flex: 1, gap: 2 },
  productCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: spacing['4'],
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  productIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.accentLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  productBody: { flex: 1, gap: 4 },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: spacing['4'],
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 8,
  },
  quickLabel: { flex: 1 },
});
