import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView } from '@/src/components/LoadingView';
import { QuickPressable } from '@/src/components/ui/QuickPressable';
import { StudentTvHomeScreen } from '@/src/components/student/StudentTvHomeScreen';
import {
  buildWelcomeBannerSlides,
  StreamingDashboardShell,
} from '@/src/components/dashboard/StreamingDashboardShell';
import { useAuth } from '@/src/lib/auth';
import {
  fetchDashboardBootstrap,
  getCachedDashboardBootstrap,
  getStudentFirstName,
  type DashboardBootstrap,
} from '@/src/lib/student';
import { fetchOttCatalog, type OttVideo } from '@/src/lib/ott';
import { buildDashboardProgramTiles } from '@/src/lib/product-catalog';
import { sortLicensedProductsByCatalogOrder } from '@/src/lib/catalog-order';
import { withLmsAbacusProductAssignments } from '@/src/lib/school-abacus';
import { hasAbacusAccess } from '@/src/lib/product-access';
import { navigateToLicensedProgram } from '@/src/lib/abacus-navigation';
import { assignedProductsFromScope, buildStudentProductScope } from '@/src/lib/paths-browse-scope';
import { openPathsBrowse } from '@/src/lib/paths-navigation';
import {
  fetchDashboardBanners,
  getCachedDashboardBanners,
  type DashboardBannerFeed,
} from '@/src/lib/dashboard-banners';
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';

/** Student home — welcome + My Programs + 21st Century Skills only. */
export function StudentDashboardScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { colors: c } = useAppAppearance();
  const { isTv } = useDeviceFormFactor();
  const tabBarInset = useTabBarBottomInset();
  const cachedBootstrap = getCachedDashboardBootstrap();
  const [loading, setLoading] = useState(!cachedBootstrap);
  const [refreshing, setRefreshing] = useState(false);
  const [bootstrap, setBootstrap] = useState<DashboardBootstrap | null>(() => cachedBootstrap ?? null);
  const [ottVideos, setOttVideos] = useState<OttVideo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [bannerFeed, setBannerFeed] = useState<DashboardBannerFeed | null>(
    () => getCachedDashboardBanners() ?? null,
  );

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else if (!getCachedDashboardBootstrap()) setLoading(true);
    setError(null);

    try {
      const [data, banners, ottCatalog] = await Promise.all([
        fetchDashboardBootstrap(isRefresh ? { refresh: true } : undefined),
        fetchDashboardBanners(),
        isTv ? fetchOttCatalog() : Promise.resolve(null),
      ]);
      setBannerFeed(banners);
      if (!data) {
        setError('Could not load your dashboard. Pull to refresh.');
        if (!getCachedDashboardBootstrap()) setBootstrap(null);
        return;
      }
      setBootstrap(data);
      if (ottCatalog?.videos) setOttVideos(ottCatalog.videos);
    } catch {
      setError('Something went wrong. Pull to refresh.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isTv]);

  useEffect(() => {
    void (async () => {
      const { hydrateStudentDashboardFromDisk } = await import('@/src/lib/student');
      const disk = await hydrateStudentDashboardFromDisk();
      if (disk) {
        setBootstrap((prev) => prev ?? disk);
        setLoading(false);
      }
    })();
    void load();
  }, [load]);

  const displayName = getStudentFirstName(bootstrap?.user?.fullName || user?.fullName);
  const studentCaption = bootstrap?.user?.educationStream
    ? `${bootstrap.user.educationStream} — your learning space`
    : 'Student — your learning space';

  const openPrograms = useCallback(() => openPathsBrowse(router, 'student'), [router]);

  const openProgram = useCallback(
    (productCode: string) => navigateToLicensedProgram(router, 'student', productCode || 'ABACUS', user),
    [router, user],
  );

  const includeAbacus = hasAbacusAccess(user);
  const showAbacus = includeAbacus && bootstrap != null;

  const { myPrograms, unsubscribedPrograms, vocationalCourses, edutalks } = useMemo(() => {
    const studentScope = buildStudentProductScope(bootstrap);
    const fromScope = assignedProductsFromScope(studentScope);
    const assigned = sortLicensedProductsByCatalogOrder(
      withLmsAbacusProductAssignments(fromScope, showAbacus),
    );

    return buildDashboardProgramTiles(assigned, {
      assignedOnly: true,
      includeAbacus: showAbacus,
      activeCatalogProducts: bootstrap?.productScope?.catalogProducts ?? null,
    });
  }, [bootstrap, showAbacus]);

  const bannerSlides = useMemo(
    () =>
      buildWelcomeBannerSlides(
        myPrograms,
        { onOpenPaths: openPrograms, onOpenProduct: openProgram },
        { feed: bannerFeed },
      ),
    [myPrograms, openPrograms, openProgram, bannerFeed],
  );

  if (error && !bootstrap) {
    return (
      <SafeAreaView style={[styles.errorRoot, { backgroundColor: c.bg }]} edges={['top']}>
        <Ionicons name="cloud-offline-outline" size={40} color={c.textMuted} />
        <Text style={[styles.errorText, { color: c.textMuted }]}>{error}</Text>
        <QuickPressable
          style={[styles.retryBtn, { backgroundColor: c.primary }]}
          onPress={() => void load()}
        >
          <Text style={styles.retryText}>Try again</Text>
        </QuickPressable>
      </SafeAreaView>
    );
  }

  if (isTv) {
    if (!bootstrap) {
      return <LoadingView label="Loading dashboard…" icon="school-outline" />;
    }
    return (
      <StudentTvHomeScreen
        welcomeName={displayName}
        roleCaption={studentCaption}
        bootstrap={bootstrap}
        subjects={bootstrap.subjects ?? []}
        ottVideos={ottVideos}
      />
    );
  }

  const programsLoading = loading && myPrograms.length === 0;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[styles.scrollContent, { paddingBottom: tabBarInset + spacing.lg }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={c.accent} />
        }
      >
        <StreamingDashboardShell
          logoSize="xl"
          welcomeName={displayName}
          roleCaption={studentCaption}
          slides={bannerSlides}
          myPrograms={myPrograms}
          programsLoading={programsLoading}
          vocationalCourses={vocationalCourses}
          edutalks={edutalks}
          centurySkillsPrograms={unsubscribedPrograms}
          onOpenPaths={openPrograms}
          onOpenProduct={openProgram}
        />
        {!programsLoading && myPrograms.length === 0 ? (
          <Text style={{ color: c.text, textAlign: 'center', padding: spacing.lg }}>No products assigned. Contact your school administrator.</Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollContent: {},
  errorRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    gap: spacing.md,
  },
  errorText: { textAlign: 'center', lineHeight: 22 },
  retryBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    borderRadius: radius.pill,
  },
  retryText: { color: '#fff', fontWeight: '700' },
});
