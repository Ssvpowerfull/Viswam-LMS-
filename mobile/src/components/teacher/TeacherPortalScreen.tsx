import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { SaStatCard } from '@/src/components/super-admin/premium-ui';
import { SaPanel } from '@/src/components/super-admin/premium-ui';
import {
  fetchTeacherCalendarEvents,
  fetchTeacherDashboard,
  fetchTeacherLearningPaths,
  type TeacherLearningSubject,
  type TeacherProductScope,
} from '@/src/lib/teacher-api';
import { TeacherPeriodsPanelNative } from '@/src/components/teacher/TeacherPeriodsPanelNative';
import { OttNativeApp } from '@/src/components/ott/OttNativeApp';
import { clearToken, clearStoredUser } from '@/src/lib/api';
import { colors, radius, spacing } from '@/src/theme';

type TabId = 'overview' | 'content' | 'ott' | 'periods' | 'classes' | 'schedule';

const TABS: { id: TabId; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'overview', label: 'Overview', icon: 'grid-outline' },
  { id: 'content', label: 'My Content', icon: 'book-outline' },
  { id: 'ott', label: 'Viswam OTT', icon: 'tv-outline' },
  { id: 'periods', label: 'Periods', icon: 'time-outline' },
  { id: 'classes', label: 'Classes', icon: 'layers-outline' },
  { id: 'schedule', label: 'Schedule', icon: 'calendar-outline' },
];

function plainSubjectName(name: string) {
  return String(name || '').replace(/\s*\([^)]*\)\s*/g, '').trim();
}

export function TeacherPortalScreen() {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>('overview');
  const [loading, setLoading] = useState(true);
  const [teacherEmail, setTeacherEmail] = useState('Teacher');
  const [stats, setStats] = useState({ totalStudents: 0, totalClasses: 0, averagePerformance: 0 });
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(null);
  const [assignedClasses, setAssignedClasses] = useState<
    Array<{
      id: string;
      name: string;
      subject?: string;
      studentCount?: number;
      schedule?: string;
      room?: string;
    }>
  >([]);
  const [contentSubjects, setContentSubjects] = useState<TeacherLearningSubject[]>([]);
  const [contentLoading, setContentLoading] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState('all');
  const [calendarEvents, setCalendarEvents] = useState<
    Array<{ title?: string; startDate?: string; subject?: string }>
  >([]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    const data = await fetchTeacherDashboard();
    if (data) {
      setStats({
        totalStudents: data.stats?.totalStudents ?? 0,
        totalClasses: data.stats?.totalClasses ?? 0,
        averagePerformance: data.stats?.averagePerformance ?? 0,
      });
      setProductScope(data.productScope ?? null);
      setAssignedClasses(data.assignedClasses || []);
      if (data.teacherEmail) setTeacherEmail(data.teacherEmail);
    }
    setLoading(false);
  }, []);

  const loadContent = useCallback(async () => {
    setContentLoading(true);
    const rows = await fetchTeacherLearningPaths();
    setContentSubjects(rows.filter((s) => (s.asliPrepContent?.length || 0) > 0));
    setContentLoading(false);
  }, []);

  const loadSchedule = useCallback(async () => {
    const d = new Date();
    const month = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    setCalendarEvents(await fetchTeacherCalendarEvents(month));
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (tab === 'content') void loadContent();
    if (tab === 'schedule') void loadSchedule();
  }, [tab, loadContent, loadSchedule]);

  const filteredContent = useMemo(() => {
    if (selectedProduct === 'all') return contentSubjects;
    return contentSubjects.filter((s) => s.productCode === selectedProduct);
  }, [contentSubjects, selectedProduct]);

  const totalItems = useMemo(
    () => filteredContent.reduce((n, s) => n + (s.asliPrepContent?.length || 0), 0),
    [filteredContent],
  );

  const handleLogout = async () => {
    await clearToken();
    await clearStoredUser();
    router.replace('/login');
  };

  if (loading) return <LoadingView label="Loading teacher portal…" />;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.logoMark}>
            <Ionicons name="school" size={20} color="#fff" />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>Teacher Portal</Text>
            <Text style={styles.email} numberOfLines={1}>
              {teacherEmail}
            </Text>
          </View>
        </View>
        <Pressable style={styles.logoutBtn} onPress={() => void handleLogout()}>
          <Ionicons name="log-out-outline" size={18} color={colors.navy} />
          <Text style={styles.logoutText}>Sign out</Text>
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabScroll}
        contentContainerStyle={styles.tabRow}
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <Pressable
              key={t.id}
              style={[styles.tabChip, active && styles.tabChipActive]}
              onPress={() => setTab(t.id)}
            >
              <Ionicons
                name={t.icon}
                size={16}
                color={active ? '#fff' : colors.textMuted}
              />
              <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {tab === 'ott' ? (
        <View style={styles.ottPane}>
          <OttNativeApp audience="teacher" />
        </View>
      ) : (
      <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
        <View style={styles.statGrid}>
          <SaStatCard label="Students" value={stats.totalStudents} icon="people-outline" accent="emerald" />
          <SaStatCard label="Classes" value={stats.totalClasses} icon="layers-outline" accent="navy" />
          <SaStatCard
            label="Products"
            value={productScope?.products?.length ?? 0}
            icon="book-outline"
            accent="sky"
          />
          <SaStatCard
            label="Avg score"
            value={`${stats.averagePerformance}%`}
            icon="star-outline"
            accent="gold"
          />
        </View>

        {tab === 'overview' ? (
          <SaPanel title="Your assigned products">
            {!productScope?.products?.length ? (
              <Text style={styles.empty}>
                No products assigned yet. Ask your school admin to assign book products, classes/levels,
                and subjects in Teacher Management.
              </Text>
            ) : (
              productScope.products.map((product) => (
                <View key={product.productCode} style={styles.productCard}>
                  <View style={styles.productHead}>
                    <Text style={styles.productName}>{product.productName}</Text>
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>
                        {product.structureType === 'level_based' ? 'Level-based' : 'Class-based'}
                      </Text>
                    </View>
                  </View>
                  {product.slots.map((slot) => (
                    <View key={`${product.productCode}-${slot.classNumber}`} style={styles.slotRow}>
                      <Text style={styles.slotLabel}>{slot.label}</Text>
                      <Text style={styles.slotSubs}>
                        {slot.subjects.length ? slot.subjects.join(' · ') : `All ${slot.tag}`}
                      </Text>
                    </View>
                  ))}
                </View>
              ))
            )}
          </SaPanel>
        ) : null}

        {tab === 'content' ? (
          <View style={styles.section}>
            <Text style={styles.filterLabel}>Filter by product</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
              <Pressable
                style={[styles.filterChip, selectedProduct === 'all' && styles.filterChipOn]}
                onPress={() => setSelectedProduct('all')}
              >
                <Text style={[styles.filterChipText, selectedProduct === 'all' && styles.filterChipTextOn]}>
                  All
                </Text>
              </Pressable>
              {(productScope?.products || []).map((p) => (
                <Pressable
                  key={p.productCode}
                  style={[styles.filterChip, selectedProduct === p.productCode && styles.filterChipOn]}
                  onPress={() => setSelectedProduct(p.productCode)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      selectedProduct === p.productCode && styles.filterChipTextOn,
                    ]}
                  >
                    {p.productName}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {contentLoading ? (
              <ActivityIndicator color={colors.emerald} style={{ marginTop: 24 }} />
            ) : filteredContent.length === 0 ? (
              <Text style={styles.empty}>No learning content for your assigned products yet.</Text>
            ) : (
              <>
                <Text style={styles.meta}>
                  {totalItems} items across {filteredContent.length} subjects
                </Text>
                {filteredContent.map((subject) => {
                  const items = subject.asliPrepContent || [];
                  return (
                    <Pressable
                      key={subject._id}
                      style={styles.contentCard}
                      onPress={() =>
                        router.push(`/teacher/subject/${subject._id}` as '/teacher/subject')
                      }
                    >
                      <View style={styles.contentHead}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.contentTitle}>
                            {plainSubjectName(subject.name || '') || subject.name}
                          </Text>
                          <Text style={styles.contentMeta}>
                            Class {subject.classNumber || '—'}
                            {subject.productCode ? ` · ${subject.productCode}` : ''}
                          </Text>
                        </View>
                        <View style={styles.countBadge}>
                          <Text style={styles.countBadgeText}>{items.length}</Text>
                        </View>
                      </View>
                      {items.slice(0, 3).map((item) => (
                        <View key={item._id} style={styles.contentLine}>
                          <Ionicons name="play-circle" size={14} color={colors.emerald} />
                          <Text style={styles.contentLineText} numberOfLines={1}>
                            {item.title || 'Untitled'}
                          </Text>
                        </View>
                      ))}
                      <Text style={styles.openLink}>Open subject →</Text>
                    </Pressable>
                  );
                })}
              </>
            )}
          </View>
        ) : null}

        {tab === 'periods' ? (
          <View style={styles.section}>
            <Text style={styles.filterLabel}>Filter by product</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterRow}>
              <Pressable
                style={[styles.filterChip, selectedProduct === 'all' && styles.filterChipOn]}
                onPress={() => setSelectedProduct('all')}
              >
                <Text style={[styles.filterChipText, selectedProduct === 'all' && styles.filterChipTextOn]}>
                  All
                </Text>
              </Pressable>
              {(productScope?.products || []).map((p) => (
                <Pressable
                  key={p.productCode}
                  style={[styles.filterChip, selectedProduct === p.productCode && styles.filterChipOn]}
                  onPress={() => setSelectedProduct(p.productCode)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      selectedProduct === p.productCode && styles.filterChipTextOn,
                    ]}
                  >
                    {p.productName}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <TeacherPeriodsPanelNative
              productScope={productScope}
              selectedProduct={selectedProduct}
            />
          </View>
        ) : null}

        {tab === 'classes' ? (
          assignedClasses.length === 0 ? (
            <Text style={styles.empty}>No classes assigned yet.</Text>
          ) : (
            assignedClasses.map((cls) => (
              <View key={cls.id} style={styles.classCard}>
                <Text style={styles.className}>{cls.name}</Text>
                <Text style={styles.classMeta}>{cls.subject || 'General'}</Text>
                <Text style={styles.classMeta}>
                  {cls.studentCount ?? 0} students · {cls.schedule || 'Not scheduled'} ·{' '}
                  {cls.room || '—'}
                </Text>
              </View>
            ))
          )
        ) : null}

        {tab === 'schedule' ? (
          <SaPanel title="Timetable & events">
            {calendarEvents.length === 0 ? (
              <Text style={styles.empty}>No events this month.</Text>
            ) : (
              calendarEvents.map((ev, i) => (
                <View key={`${ev.startDate}-${i}`} style={styles.eventRow}>
                  <Text style={styles.eventTitle}>{ev.title || 'Event'}</Text>
                  <Text style={styles.eventMeta}>
                    {ev.startDate ? new Date(ev.startDate).toLocaleDateString() : ''}
                    {ev.subject ? ` · ${ev.subject}` : ''}
                  </Text>
                </View>
              ))
            )}
          </SaPanel>
        ) : null}
      </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.white,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  logoMark: {
    width: 40,
    height: 40,
    borderRadius: radius.lg,
    backgroundColor: colors.emerald,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { flex: 1, minWidth: 0 },
  eyebrow: { fontSize: 10, color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8 },
  email: { fontSize: 16, fontWeight: '600', color: colors.navy },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  logoutText: { fontSize: 12, color: colors.navy, fontWeight: '600' },
  tabScroll: { maxHeight: 52, backgroundColor: colors.white, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  tabRow: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: 8 },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceLight,
  },
  tabChipActive: { backgroundColor: colors.emerald, borderColor: colors.emerald },
  tabLabel: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  tabLabelActive: { color: '#fff' },
  body: { flex: 1 },
  ottPane: { flex: 1, minHeight: 0 },
  bodyContent: { padding: spacing.lg, paddingBottom: 48, gap: spacing.md },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  section: { gap: spacing.sm },
  filterLabel: { fontSize: 13, color: colors.textMuted, fontWeight: '600' },
  filterRow: { flexGrow: 0 },
  filterChip: {
    marginRight: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  filterChipOn: { backgroundColor: colors.emerald, borderColor: colors.emerald },
  filterChipText: { fontSize: 12, fontWeight: '600', color: colors.navy },
  filterChipTextOn: { color: '#fff' },
  empty: { textAlign: 'center', color: colors.textMuted, fontSize: 14, paddingVertical: 24 },
  meta: { fontSize: 13, color: colors.textMuted },
  productCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    backgroundColor: colors.surfaceLight,
  },
  productHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 },
  productName: { fontSize: 15, fontWeight: '700', color: colors.navy },
  badge: { backgroundColor: 'rgba(0,168,107,0.12)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full },
  badgeText: { fontSize: 10, fontWeight: '700', color: colors.emerald },
  slotRow: {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    padding: 10,
    marginTop: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  slotLabel: { fontSize: 14, fontWeight: '600', color: colors.navy },
  slotSubs: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  contentCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    backgroundColor: colors.white,
    marginBottom: spacing.sm,
  },
  contentHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  contentTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  contentMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  countBadge: {
    backgroundColor: colors.surfaceLight,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  countBadgeText: { fontSize: 12, fontWeight: '700', color: colors.navy },
  contentLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  contentLineText: { flex: 1, fontSize: 12, color: colors.textMuted },
  openLink: { marginTop: 10, fontSize: 12, fontWeight: '700', color: colors.emerald },
  classCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    backgroundColor: colors.white,
    marginBottom: spacing.sm,
  },
  className: { fontSize: 16, fontWeight: '700', color: colors.navy },
  classMeta: { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  eventRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  eventTitle: { fontSize: 14, fontWeight: '600', color: colors.navy },
  eventMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
});
