import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect, type Href } from 'expo-router';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';
import {
  buildWelcomeBannerSlides,
  StreamingDashboardShell,
} from '@/src/components/dashboard/StreamingDashboardShell';
import { fetchDashboardBanners, getCachedDashboardBanners, type DashboardBannerFeed } from '@/src/lib/dashboard-banners';
import { LearningPathPreviewModal } from '@/src/components/LearningPathPreviewModal';
import { TeacherPeriodsPanelNative } from '@/src/components/teacher/TeacherPeriodsPanelNative';
import { TeacherScopeFiltersNative } from '@/src/components/teacher/TeacherScopeFiltersNative';
import { useLearningPathPreview } from '@/src/hooks/useLearningPathPreview';
import { useRestorePortraitOnFocus } from '@/src/hooks/useRestorePortraitOnFocus';
import { useAuth } from '@/src/lib/auth';
import { subjectGradient } from '@/src/lib/gamification';
import {
  isDocumentContent,
  isLearningPathVideoContent,
  isOttVideoContent,
  isVideoContent,
  normalizeLearningPathItem,
} from '@/src/lib/learning-path-content';
import {
  fetchTeacherDashboard,
  fetchTeacherLearningPaths,
  getCachedTeacherDashboard,
  getCachedTeacherLearningPaths,
  hydrateTeacherDashboardFromScreenCache,
  invalidateTeacherContentCache,
  normalizeTeacherProductCode,
  teacherClassOptionsFromScope,
  teacherContentMatchesFilters,
  teacherSubjectOptionsFromScope,
  type TeacherLearningSubject,
  type TeacherProductScope,
} from '@/src/lib/teacher-api';
import { classFilterValuesMatch } from '@/src/lib/subject-names';
import { buildDashboardProgramTiles } from '@/src/lib/product-catalog';
import { navigateToLicensedProgram } from '@/src/lib/abacus-navigation';
import { withLmsAbacusProductAssignments } from '@/src/lib/school-abacus';
import { hasAbacusAccess } from '@/src/lib/product-access';
import { sortLicensedProductsByCatalogOrder } from '@/src/lib/catalog-order';
import { assignedProductsFromScope } from '@/src/lib/paths-browse-scope';
import {
  navigateToPathsContent,
  openPathsBrowse,
} from '@/src/lib/paths-navigation';
import { colors, radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';

export type TeacherDashboardTab = 'home' | 'content' | 'periods' | 'classes';

type Props = {
  tab?: TeacherDashboardTab;
};

function plainSubjectName(name: string) {
  return String(name || '').replace(/\s*\([^)]*\)\s*/g, '').trim();
}

function teacherDisplayName(fullName?: string, email?: string): string {
  if (fullName?.trim()) return fullName.trim().split(/\s+/)[0];
  const local = (email || 'Teacher').split('@')[0] || 'Teacher';
  const part = local.split(/[._-]/)[0] || 'Teacher';
  return part.charAt(0).toUpperCase() + part.slice(1);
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

function TeacherHero({
  name,
  email,
  productCount,
  onContent,
  onOtt,
  onPeriods,
  onOpenAccount,
}: {
  name: string;
  email: string;
  productCount: number;
  onContent: () => void;
  onOtt: () => void;
  onPeriods: () => void;
  onOpenAccount: () => void;
}) {
  return (
    <LinearGradient
      colors={['#0B1F3A', '#153456', '#1e4a7a']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.hero}
    >
      <View style={styles.heroTopRow}>
        <ViswamLogo size="xs" variant="light" showCompany={false} style={styles.heroBrand} />
        <Pressable style={styles.logoutBtn} onPress={onOpenAccount} accessibilityLabel="Account" hitSlop={8}>
          <Ionicons name="person-outline" size={18} color="#fff" />
        </Pressable>
      </View>
      <Text style={styles.heroTitle}>Welcome back, {name}</Text>
      <Text style={styles.heroSub} numberOfLines={2}>
        {email} - manage classes, content, and offline OTT for your students.
      </Text>
      <View style={styles.heroActions}>
        <Pressable style={styles.heroPrimaryBtn} onPress={onContent}>
          <Ionicons name="book-outline" size={16} color={colors.navy} />
          <Text style={styles.heroPrimaryText}>My content</Text>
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
          <Ionicons name="briefcase-outline" size={16} color={colors.gold} />
          <Text style={styles.goalTitle}>Your workspace</Text>
        </View>
        <Text style={styles.goalPercent}>{productCount}</Text>
        <Text style={styles.goalMeta}>
          assigned product{productCount !== 1 ? 's' : ''} · content · periods · OTT
        </Text>
      </View>
    </LinearGradient>
  );
}

function ProductCard({
  productName,
  structureType,
  slots,
}: {
  productName: string;
  structureType: string;
  slots: Array<{ classNumber: string; label: string; subjects: string[]; tag: string }>;
}) {
  const gradient = subjectGradient(productName);
  return (
    <View style={styles.productCard}>
      <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.productGradient}>
        <View style={styles.productHead}>
          <Text style={styles.productName}>{productName}</Text>
          <View style={styles.productBadge}>
            <Text style={styles.productBadgeText}>
              {structureType === 'level_based' ? 'Level-based' : 'Class-based'}
            </Text>
          </View>
        </View>
        {slots.map((slot) => (
          <View key={`${productName}-${slot.classNumber}`} style={styles.slotRow}>
            <Text style={styles.slotLabel}>{slot.label}</Text>
            <Text style={styles.slotSubs} numberOfLines={3}>
              {slot.subjects.length
                ? slot.subjects.join(' · ')
                : 'No subjects assigned - ask admin to update your profile'}
            </Text>
          </View>
        ))}
      </LinearGradient>
    </View>
  );
}

function ContentSubjectCard({
  subject,
  onPress,
  onOpenItem,
}: {
  subject: TeacherLearningSubject;
  onPress: () => void;
  onOpenItem: (item: NonNullable<TeacherLearningSubject['vishwamEduContent']>[number]) => void;
}) {
  const items = subject.vishwamEduContent || [];
  const gradient = subjectGradient(subject.name || 'General');
  return (
    <View style={styles.contentCard}>
      <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.contentGradient}>
        <View style={styles.contentHead}>
          <View style={styles.contentIconWrap}>
            <Ionicons name="library-outline" size={18} color="#fff" />
          </View>
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{items.length}</Text>
          </View>
        </View>
        <Text style={styles.contentTitle} numberOfLines={2}>
          {plainSubjectName(subject.name || '') || subject.name}
        </Text>
        <Text style={styles.contentMeta}>
          Class {subject.classNumber || '-'}
          {subject.productCode ? ` · ${subject.productCode}` : ''}
        </Text>
        {items.map((item) => {
          const learningItem = normalizeLearningPathItem(item);
          const isDoc = isDocumentContent(learningItem);
          const isVideo =
            !isDoc &&
            (isLearningPathVideoContent(learningItem) ||
              isOttVideoContent(learningItem) ||
              isVideoContent(learningItem));
          return (
            <Pressable
              key={item._id}
              style={styles.contentLine}
              onPress={() => onOpenItem(item)}
            >
              <Ionicons
                name={isDoc ? 'document-text-outline' : isVideo ? 'play-circle' : 'book-outline'}
                size={12}
                color="rgba(255,255,255,0.85)"
              />
              <Text style={styles.contentLineText} numberOfLines={1}>
                {item.title || 'Untitled'}
              </Text>
              <Ionicons name="chevron-forward" size={12} color="rgba(255,255,255,0.7)" />
            </Pressable>
          );
        })}
        <Pressable style={styles.contentCta} onPress={onPress}>
          <Text style={styles.contentCtaText}>View all in subject</Text>
          <Ionicons name="arrow-forward" size={14} color="rgba(255,255,255,0.9)" />
        </Pressable>
      </LinearGradient>
    </View>
  );
}

function ClassCard({
  cls,
}: {
  cls: {
    id: string;
    name: string;
    subject?: string;
    studentCount?: number;
    schedule?: string;
    room?: string;
  };
}) {
  return (
    <View style={styles.classCard}>
      <View style={styles.classIcon}>
        <Ionicons name="people-outline" size={20} color={colors.emerald} />
      </View>
      <View style={styles.classBody}>
        <Text style={styles.className}>{cls.name}</Text>
        <Text style={styles.classMeta}>{cls.subject || 'General'}</Text>
        <Text style={styles.classMeta}>
          {cls.studentCount ?? 0} students · {cls.schedule || 'Not scheduled'} · {cls.room || '-'}
        </Text>
      </View>
    </View>
  );
}

function subjectsWithContent(rows: TeacherLearningSubject[]): TeacherLearningSubject[] {
  return rows.filter((s) => (s.vishwamEduContent?.length || 0) > 0);
}

export function TeacherDashboardScreen({ tab = 'home' }: Props) {
  const router = useRouter();
  const { user } = useAuth();
  useRestorePortraitOnFocus();
  const { colors } = useAppAppearance();
  const tabBarInset = useTabBarBottomInset();
  const isHome = tab === 'home';
  const cachedDashboard = getCachedTeacherDashboard();
  const [loading, setLoading] = useState(() => !cachedDashboard);
  const [refreshing, setRefreshing] = useState(false);
  const [teacherEmail, setTeacherEmail] = useState(() => cachedDashboard?.teacherEmail || 'Teacher');
  const [stats, setStats] = useState(() => ({
    totalStudents: cachedDashboard?.stats?.totalStudents ?? 0,
    totalClasses: cachedDashboard?.stats?.totalClasses ?? 0,
    averagePerformance: cachedDashboard?.stats?.averagePerformance ?? 0,
  }));
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(
    () => cachedDashboard?.productScope ?? null,
  );
  const [assignedClasses, setAssignedClasses] = useState<
    Array<{
      id: string;
      name: string;
      subject?: string;
      studentCount?: number;
      schedule?: string;
      room?: string;
    }>
  >(() => (cachedDashboard?.assignedClasses as never) || []);
  const [contentSubjects, setContentSubjects] = useState<TeacherLearningSubject[]>(() => {
    const cached = getCachedTeacherLearningPaths();
    return cached ? subjectsWithContent(cached) : [];
  });
  const [contentLoading, setContentLoading] = useState(() => !getCachedTeacherLearningPaths()?.length);
  const [selectedProduct, setSelectedProduct] = useState('all');
  const [selectedClass, setSelectedClass] = useState('all');
  const [selectedSubject, setSelectedSubject] = useState('all');
  const [bannerFeed, setBannerFeed] = useState<DashboardBannerFeed | null>(
    () => getCachedDashboardBanners() ?? null,
  );
  const { preview, previewLoading, landscapePending, openLearningPathItem, closePreview } = useLearningPathPreview({
    ottAudience: 'teacher',
  });

  const refreshBanners = useCallback(async () => {
    const feed = await fetchDashboardBanners();
    setBannerFeed(feed);
  }, []);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    const refreshOpts = isRefresh ? ({ refresh: true } as const) : undefined;
    if (isRefresh) setRefreshing(true);
    else if (isHome && getCachedTeacherDashboard() === undefined) setLoading(true);

    const needContent = tab === 'content';
    if (needContent && (isRefresh || !getCachedTeacherLearningPaths()?.length)) {
      setContentLoading(true);
    }

    const [data, contentRows] = await Promise.all([
      fetchTeacherDashboard(refreshOpts),
      needContent ? fetchTeacherLearningPaths(undefined, refreshOpts) : Promise.resolve(null),
    ]);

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
    setRefreshing(false);

    if (isHome) {
      void refreshBanners();
    }

    if (needContent && contentRows) {
      const next = subjectsWithContent(contentRows);
      setContentSubjects((prev) => {
        if (!contentRows.length && prev.length) return prev;
        return next;
      });
      setContentLoading(false);
    }
  }, [tab, isHome, refreshBanners]);

  useFocusEffect(
    useCallback(() => {
      if (!isHome) return;
      void refreshBanners();
    }, [isHome, refreshBanners]),
  );

  // Paint My Programs from the last persisted dashboard while the network loads.
  useEffect(() => {
    if (getCachedTeacherDashboard() !== undefined) return;
    let cancelled = false;
    void hydrateTeacherDashboardFromScreenCache().then((persisted) => {
      if (cancelled || !persisted) return;
      setProductScope((prev) => prev ?? persisted.productScope ?? null);
      setAssignedClasses((prev) => (prev.length ? prev : ((persisted.assignedClasses as never) || [])));
      if (persisted.teacherEmail) setTeacherEmail((prev) => (prev === 'Teacher' ? persisted.teacherEmail! : prev));
      if (persisted.stats) {
        setStats((prev) =>
          prev.totalStudents || prev.totalClasses
            ? prev
            : {
                totalStudents: persisted.stats?.totalStudents ?? 0,
                totalClasses: persisted.stats?.totalClasses ?? 0,
                averagePerformance: persisted.stats?.averagePerformance ?? 0,
              },
        );
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void loadDashboard();
    if (isHome) {
      void import('@/src/lib/teacher-api').then(({ fetchTeacherLearningPaths }) => {
        void fetchTeacherLearningPaths().catch(() => {});
      });
      void import('@/src/lib/paths-prefetch').then(({ prefetchPathsBrowseData }) => {
        prefetchPathsBrowseData('teacher');
      });
    }
  }, [loadDashboard, isHome]);

  // Changing product clears the downstream class + subject.
  useEffect(() => {
    setSelectedClass('all');
    setSelectedSubject('all');
  }, [selectedProduct]);

  // Changing class clears the downstream subject.
  useEffect(() => {
    setSelectedSubject('all');
  }, [selectedClass]);

  const classOptions = useMemo(
    () => teacherClassOptionsFromScope(productScope, selectedProduct),
    [productScope, selectedProduct],
  );

  const subjectOptions = useMemo(
    () => teacherSubjectOptionsFromScope(productScope, selectedProduct, selectedClass),
    [productScope, selectedProduct, selectedClass],
  );

  const filteredContent = useMemo(() => {
    const byProduct =
      selectedProduct === 'all'
        ? contentSubjects
        : contentSubjects.filter(
            (s) => normalizeTeacherProductCode(s.productCode) === normalizeTeacherProductCode(selectedProduct),
          );

    return byProduct
      .filter((subject) => teacherContentMatchesFilters(subject, selectedClass, selectedSubject))
      .map((subject) => {
        if (selectedClass === 'all') return subject;
        const items = (subject.vishwamEduContent || []).filter((item) =>
          classFilterValuesMatch(String(item.classNumber || subject.classNumber || ''), selectedClass),
        );
        return { ...subject, vishwamEduContent: items };
      })
      .filter((subject) => (subject.vishwamEduContent?.length || 0) > 0);
  }, [contentSubjects, selectedProduct, selectedClass, selectedSubject]);

  const totalItems = useMemo(
    () => filteredContent.reduce((n, s) => n + (s.vishwamEduContent?.length || 0), 0),
    [filteredContent],
  );

  const displayName = teacherDisplayName(user?.fullName, teacherEmail || user?.email);

  const goPaths = () => openPathsBrowse(router, 'teacher');

  const openProduct = useCallback(
    (productCode: string) => navigateToLicensedProgram(router, 'teacher', productCode, user),
    [router],
  );

  const includeAbacus = hasAbacusAccess(user);
  // Wait for product scope before injecting Abacus - avoids a ~1s flash of the
  // bundled static poster before the API posterUrl arrives.
  const showAbacus = includeAbacus && productScope != null;

  const assignedProducts = useMemo(
    () =>
      sortLicensedProductsByCatalogOrder(
        withLmsAbacusProductAssignments(
          assignedProductsFromScope(productScope).map((product) => ({
            productCode: product.productCode,
            productName: product.productName,
            structureType: product.structureType,
            posterUrl: product.posterUrl,
            posterCacheKey: product.posterUrl || product.updatedAt,
            sortOrder: product.sortOrder,
          })),
          showAbacus,
        ),
      ),
    [showAbacus, productScope],
  );

  const { myPrograms, unsubscribedPrograms, vocationalCourses, edutalks } = useMemo(
    () =>
      buildDashboardProgramTiles(assignedProducts, {
        includeAbacus: showAbacus,
        activeCatalogProducts: productScope?.catalogProducts ?? null,
      }),
    [assignedProducts, showAbacus, productScope?.catalogProducts],
  );

  const productCount = assignedProducts.length;

  const bannerSlides = useMemo(
    () =>
      buildWelcomeBannerSlides(
        myPrograms,
        {
          onOpenPaths: goPaths,
          onOpenProduct: openProduct,
        },
        { feed: bannerFeed },
      ),
    [myPrograms, goPaths, openProduct, bannerFeed],
  );

  const scopeFilters = (
    <TeacherScopeFiltersNative
      productScope={productScope}
      selectedProduct={selectedProduct}
      selectedClass={selectedClass}
      selectedSubject={selectedSubject}
      classOptions={classOptions}
      subjectOptions={subjectOptions}
      onProductChange={setSelectedProduct}
      onClassChange={setSelectedClass}
      onSubjectChange={setSelectedSubject}
    />
  );

  const openSubject = (subjectId: string) => {
    router.push(`/teacher/subject/${subjectId}`);
  };

  // Never gate the whole screen on the dashboard fetch - paint the shell
  // (header, banner, tabs) instantly and let My Programs fill in as data lands.
  const programsLoading = loading && myPrograms.length === 0;

  return (
    <SafeAreaView
      style={[styles.root, isHome && { backgroundColor: colors.bg }]}
      edges={['top']}
    >
      <ScrollView
        style={styles.body}
        contentContainerStyle={[
          styles.bodyContent,
          isHome && styles.bodyContentDark,
          { paddingBottom: tabBarInset + spacing.lg },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              invalidateTeacherContentCache();
              void loadDashboard(true);
            }}
            tintColor={isHome ? colors.accent : colors.primary}
          />
        }
      >
        {tab === 'home' ? (
          <StreamingDashboardShell
            logoSize="xl"
            welcomeName={displayName}
            roleCaption={`${teacherEmail || user?.email || 'Teacher'} - classes, content & offline learning`}
            slides={bannerSlides}
            myPrograms={myPrograms}
            programsLoading={programsLoading}
            vocationalCourses={vocationalCourses}
            edutalks={edutalks}
            centurySkillsPrograms={unsubscribedPrograms}
            onOpenPaths={goPaths}
            onOpenVideo={(contentId, productCode) =>
              navigateToPathsContent(router, 'teacher', contentId, productCode)
            }
            onOpenProduct={openProduct}
          />
        ) : null}

        {tab === 'content' ? (
          <View style={styles.section}>
            <View style={[styles.sectionHeader, styles.sectionHeaderFirst]}>
              <Text style={styles.sectionTitle}>My content</Text>
              <Text style={styles.sectionSub}>Learning path materials for your classes</Text>
            </View>
            {scopeFilters}
            {contentLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
            ) : filteredContent.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptySub}>No learning content for your assigned products yet.</Text>
              </View>
            ) : (
              <>
                <Text style={styles.meta}>
                  {totalItems} items across {filteredContent.length} subjects
                </Text>
                {filteredContent.map((subject) => (
                  <ContentSubjectCard
                    key={subject._id}
                    subject={subject}
                    onPress={() => openSubject(subject._id)}
                    onOpenItem={(item) =>
                      openLearningPathItem(
                        normalizeLearningPathItem({
                          _id: item._id,
                          title: item.title,
                          fileUrl: item.fileUrl,
                          fileUrls: item.fileUrls,
                          youtubeUrl: item.youtubeUrl,
                          contentChannel: item.contentChannel,
                          type: item.type,
                          contentType: item.contentType,
                        }),
                      )
                    }
                  />
                ))}
              </>
            )}
          </View>
        ) : null}

        {tab === 'periods' ? (
          <View style={styles.section}>
            <View style={[styles.sectionHeader, styles.sectionHeaderFirst]}>
              <Text style={styles.sectionTitle}>Periods</Text>
              <Text style={styles.sectionSub}>Manage lesson periods by product</Text>
            </View>
            {scopeFilters}
            <TeacherPeriodsPanelNative
              productScope={productScope}
              selectedProduct={selectedProduct}
              classFilter={selectedClass}
              subjectFilter={selectedSubject}
            />
          </View>
        ) : null}

        {tab === 'classes' ? (
          <View style={styles.section}>
            <View style={[styles.sectionHeader, !isHome && styles.sectionHeaderFirst]}>
              <Text style={styles.sectionTitle}>Your classes</Text>
              <Text style={styles.sectionSub}>Students, schedule, and rooms</Text>
            </View>
            {assignedClasses.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptySub}>No classes assigned yet.</Text>
              </View>
            ) : (
              assignedClasses.map((cls) => <ClassCard key={cls.id} cls={cls} />)
            )}
          </View>
        ) : null}
      </ScrollView>
      <LearningPathPreviewModal
        preview={preview}
        loading={previewLoading}
        landscapePending={landscapePending}
        onClose={closePreview}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
  bodyContent: { paddingBottom: spacing.xl },
  bodyContentDark: { paddingBottom: spacing.xl },
  homeFooter: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.lg,
  },
  homeFooterTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: spacing.sm,
  },
  hero: {
    marginHorizontal: spacing.md,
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
  heroBrand: {
    flex: 1,
    minWidth: 0,
  },
  heroEyebrow: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
    color: 'rgba(52, 211, 153, 0.9)',
    flex: 1,
  },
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
    paddingHorizontal: spacing.md,
    marginTop: spacing.md,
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
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    color: colors.textMuted,
  },
  statChipValue: { marginTop: 6, fontSize: 24, fontWeight: '800', color: colors.text },
  statChipHint: { marginTop: 2, fontSize: 12, color: colors.textMuted },

  sectionHeader: {
    paddingHorizontal: spacing.md,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  sectionHeaderFirst: { marginTop: spacing.sm },
  sectionTitle: { fontSize: 20, fontWeight: '800', color: colors.navy },
  sectionSub: { marginTop: 4, fontSize: 13, color: colors.textMuted },
  section: { gap: spacing.sm },

  productCard: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  productGradient: { padding: spacing.md },
  productHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 8 },
  productName: { fontSize: 17, fontWeight: '800', color: '#fff', flex: 1 },
  productBadge: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  productBadgeText: { fontSize: 10, fontWeight: '700', color: '#fff' },
  slotRow: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radius.md,
    padding: 10,
    marginTop: 6,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  slotLabel: { fontSize: 14, fontWeight: '600', color: '#fff' },
  slotSubs: { fontSize: 12, color: 'rgba(255,255,255,0.75)', marginTop: 4 },

  contentCard: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  contentGradient: { padding: spacing.md, minHeight: 130 },
  contentHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  contentIconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadge: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  countBadgeText: { fontSize: 12, fontWeight: '700', color: '#fff' },
  contentTitle: { marginTop: spacing.sm, fontSize: 17, fontWeight: '800', color: '#fff' },
  contentMeta: { marginTop: 4, fontSize: 12, color: 'rgba(255,255,255,0.75)' },
  contentLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, paddingVertical: 4 },
  contentLineText: { flex: 1, fontSize: 12, color: 'rgba(255,255,255,0.85)' },
  contentCta: { marginTop: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 4 },
  contentCtaText: { color: 'rgba(255,255,255,0.9)', fontWeight: '600', fontSize: 13 },

  classCard: {
    flexDirection: 'row',
    gap: spacing.md,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  classIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: 'rgba(0,168,107,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  classBody: { flex: 1, minWidth: 0 },
  className: { fontSize: 16, fontWeight: '700', color: colors.navy },
  classMeta: { fontSize: 12, color: colors.textMuted, marginTop: 4 },

  emptyCard: {
    marginHorizontal: spacing.md,
    padding: spacing.lg,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    gap: spacing.xs,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  emptySub: { fontSize: 13, color: colors.textMuted, textAlign: 'center' },
  meta: { fontSize: 13, color: colors.textMuted, paddingHorizontal: spacing.md, marginBottom: spacing.sm },
});
