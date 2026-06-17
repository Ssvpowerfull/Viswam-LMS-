import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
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
  teacherProductsLabel,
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
import { colors, radius, spacing } from '@/src/theme';
import { layout, spacing as dsSpacing } from '@/src/design-system/tokens/spacing';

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

function adminWelcomeName(schoolName?: string | null, fullName?: string | null): string {
  const school = String(schoolName || '').trim();
  if (school) return school;
  if (fullName?.trim()) return fullName.trim().split(/\s+/)[0];
  return 'School';
}

function StatChip({
  label,
  value,
  hint,
  icon,
  iconColor,
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
}) {
  return (
    <View style={styles.statChip}>
      <View style={styles.statChipHeader}>
        <Ionicons name={icon} size={16} color={iconColor} />
        <Text style={styles.statChipLabel}>{label}</Text>
      </View>
      <Text style={styles.statChipValue}>{value}</Text>
      {hint ? <Text style={styles.statChipHint}>{hint}</Text> : null}
    </View>
  );
}

function AdminHero({
  name,
  productCount,
  studentCount,
  teacherCount,
  classCount,
  onClasses,
  onOtt,
  onPeriods,
  onLogout,
}: {
  name: string;
  productCount: number;
  studentCount: number;
  teacherCount: number;
  classCount: number;
  onClasses: () => void;
  onOtt: () => void;
  onPeriods: () => void;
  onLogout: () => void;
}) {
  return (
    <LinearGradient
      colors={['#0B1F3A', '#153456', '#1e4a7a']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <View style={styles.heroTopRow}>
        <ViswamLogo size="sm" variant="light" showCompany={false} style={styles.heroBrand} />
        <Pressable style={styles.logoutBtn} onPress={onLogout} accessibilityLabel="Sign out" hitSlop={8}>
          <Ionicons name="log-out-outline" size={20} color="#fff" />
        </Pressable>
      </View>
      <Text style={styles.heroTitle}>Welcome back, {name}</Text>
      <Text style={styles.heroSub} numberOfLines={2}>
        School admin — manage students, teachers, periods, and Viswam OTT for your school.
      </Text>
      <View style={styles.heroActions}>
        <Pressable style={styles.heroPrimaryBtn} onPress={onClasses}>
          <Ionicons name="layers-outline" size={16} color={colors.navy} />
          <Text style={styles.heroPrimaryText}>Classes</Text>
        </Pressable>
        <Pressable style={styles.heroSecondaryBtn} onPress={onOtt}>
          <Ionicons name="tv-outline" size={16} color="#fff" />
          <Text style={styles.heroSecondaryText}>Viswam OTT</Text>
        </Pressable>
        <Pressable style={styles.heroSecondaryBtn} onPress={onPeriods}>
          <Ionicons name="time-outline" size={16} color="#fff" />
          <Text style={styles.heroSecondaryText}>Periods</Text>
        </Pressable>
      </View>
      <View style={styles.goalCard}>
        <View style={styles.goalHeader}>
          <Ionicons name="school-outline" size={16} color={colors.gold} />
          <Text style={styles.goalTitle}>Your school</Text>
        </View>
        <Text style={styles.goalPercent}>{productCount}</Text>
        <Text style={styles.goalMeta}>
          licensed product{productCount !== 1 ? 's' : ''} · {studentCount} students · {teacherCount}{' '}
          teachers · {classCount} classes
        </Text>
      </View>
    </LinearGradient>
  );
}

export function AdminHomeHub() {
  const router = useRouter();
  const { theme } = useTheme();
  const { user, signOut } = useAuth();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats>({});
  const [events, setEvents] = useState<AdminCalendarEvent[]>([]);
  const [teachers, setTeachers] = useState<AdminTeacherRow[]>([]);
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(null);
  const [productCatalog, setProductCatalog] = useState<{ code?: string; name?: string }[]>([]);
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
    setProductCatalog(workspace?.products || []);
    setClassCount(workspace?.classes?.length ?? body?.data?.totalClasses ?? 0);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <LoadingView label="Loading dashboard…" />;

  const productCount = productScope?.products?.length ?? 0;
  const welcomeName = adminWelcomeName(user?.schoolName, user?.fullName);
  const studentCount = stats.totalStudents ?? 0;
  const teacherCount = stats.totalTeachers ?? teachers.length;
  const resolvedClassCount = classCount || (stats.totalClasses ?? 0);

  const handleLogout = async () => {
    await signOut();
    router.replace('/login');
  };

  return (
    <ScrollView
      style={[styles.root, { backgroundColor: theme.colors.background }]}
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
    >
      <AdminHero
        name={welcomeName}
        productCount={productCount}
        studentCount={studentCount}
        teacherCount={teacherCount}
        classCount={resolvedClassCount}
        onClasses={() => router.push('/admin/classes')}
        onOtt={() => router.push('/admin/ott')}
        onPeriods={() => router.push('/admin/periods')}
        onLogout={() => void handleLogout()}
      />

      <View style={styles.statsGrid}>
        <StatChip
          label="Students"
          value={studentCount}
          hint="Across your school"
          icon="people-outline"
          iconColor={colors.emerald}
        />
        <StatChip
          label="Teachers"
          value={teacherCount}
          hint="On staff"
          icon="school-outline"
          iconColor={colors.navy}
        />
        <StatChip
          label="Classes"
          value={resolvedClassCount}
          hint="Licensed ranges"
          icon="layers-outline"
          iconColor="#0369a1"
        />
        <StatChip
          label="Products"
          value={productCount}
          hint="Book products"
          icon="cube-outline"
          iconColor="#b45309"
        />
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
        teachers.slice(0, 8).map((t) => {
          const productsLine = teacherProductsLabel(t, productCatalog);
          return (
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
              </DsText>
              {productsLine ? (
                <DsText variant="caption" color="muted" numberOfLines={2}>
                  {productsLine}
                </DsText>
              ) : null}
            </View>
          </View>
        );
        })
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
    paddingTop: dsSpacing['2'],
    paddingBottom: dsSpacing['10'],
  },
  hero: {
    marginTop: spacing.sm,
    borderRadius: radius.xl,
    padding: spacing.lg,
    overflow: 'hidden',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  heroBrand: { flex: 1, minWidth: 0 },
  logoutBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.5,
    lineHeight: 32,
  },
  heroSub: {
    marginTop: spacing.sm,
    fontSize: 14,
    lineHeight: 20,
    color: 'rgba(255,255,255,0.8)',
  },
  heroActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  heroPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.lg,
  },
  heroPrimaryText: { color: colors.navy, fontWeight: '700', fontSize: 14 },
  heroSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.lg,
  },
  heroSecondaryText: { color: '#fff', fontWeight: '600', fontSize: 14 },
  goalCard: {
    marginTop: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
    backgroundColor: 'rgba(255,255,255,0.1)',
    padding: spacing.md,
  },
  goalHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  goalTitle: { color: 'rgba(255,255,255,0.9)', fontSize: 13, fontWeight: '600' },
  goalPercent: { marginTop: 6, fontSize: 28, fontWeight: '800', color: '#fff' },
  goalMeta: { fontSize: 12, color: 'rgba(255,255,255,0.7)', marginTop: 2 },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
    marginBottom: spacing['6'],
  },
  statChip: {
    width: '48%',
    flexGrow: 1,
    minWidth: '46%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statChipHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statChipLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: colors.textMuted,
  },
  statChipValue: { marginTop: 6, fontSize: 24, fontWeight: '800', color: colors.text },
  statChipHint: { marginTop: 2, fontSize: 12, color: colors.textMuted },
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
