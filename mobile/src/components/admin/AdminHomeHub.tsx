import { LoadErrorView } from '@/src/components/LoadErrorView';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  buildWelcomeBannerSlides,
  StreamingDashboardShell,
} from '@/src/components/dashboard/StreamingDashboardShell';
import { fetchDashboardBanners, getCachedDashboardBanners, type DashboardBannerFeed } from '@/src/lib/dashboard-banners';
import { apiFetch } from '@/src/lib/api';
import { useAuth } from '@/src/lib/auth';
import {
  buildSchoolAdminProductScope,
  fetchAdminProductWorkspace,
  getCachedAdminProductWorkspace,
  hydrateAdminHomeFromScreenCache,
  persistAdminHomeScreenCache,
} from '@/src/lib/admin-api';
import { buildDashboardProgramTiles } from '@/src/lib/product-catalog';
import { isAbacusProductRef } from '@/src/lib/school-abacus';
import { sortLicensedProductsByCatalogOrder } from '@/src/lib/catalog-order';
import { navigateToLicensedProgram } from '@/src/lib/abacus-navigation';
import {
  navigateToPathsContent,
  openPathsBrowse,
} from '@/src/lib/paths-navigation';
import { assignedProductsFromScope } from '@/src/lib/paths-browse-scope';
import { prefetchPathsBrowseData } from '@/src/lib/paths-prefetch';
import { type TeacherProductScope } from '@/src/lib/teacher-api';
import { STREAMING_BG } from '@/src/theme/streaming';
import { spacing as dsSpacing } from '@/src/design-system/tokens/spacing';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';

type DashboardStats = {
  totalStudents?: number;
  totalTeachers?: number;
  totalClasses?: number;
};

function adminWelcomeName(
  schoolName?: string | null,
  fullName?: string | null,
  username?: string | null,
): string {
  const full = String(fullName || '').trim();
  if (full) return full.split(/\s+/)[0];
  const school = String(schoolName || '').trim();
  if (school.length > 1) return school;
  const user = String(username || '').trim();
  if (user) return user.split(/[._-]/)[0];
  return 'Admin';
}

export function AdminHomeHub() {
  const router = useRouter();
  const { user } = useAuth();
  const tabBarInset = useTabBarBottomInset();
  const cachedWorkspace = getCachedAdminProductWorkspace();
  const [loading, setLoading] = useState(() => !cachedWorkspace);
  const [stats, setStats] = useState<DashboardStats>({});
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(
    () => (cachedWorkspace ? buildSchoolAdminProductScope(cachedWorkspace) : null),
  );
  const [classCount, setClassCount] = useState(() => cachedWorkspace?.classes?.length ?? 0);
  const [bannerFeed, setBannerFeed] = useState<DashboardBannerFeed | null>(
    () => getCachedDashboardBanners() ?? null,
  );

  const refreshBanners = useCallback(async () => {
    const feed = await fetchDashboardBanners();
    setBannerFeed(feed);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refreshBanners();
    }, [refreshBanners]),
  );

  useEffect(() => {
    if (getCachedAdminProductWorkspace()) return;
    let cancelled = false;
    void hydrateAdminHomeFromScreenCache().then((persisted) => {
      if (cancelled || !persisted?.workspace) return;
      setProductScope(buildSchoolAdminProductScope(persisted.workspace));
      setStats(persisted.stats ?? {});
      setClassCount(persisted.workspace?.classes?.length ?? persisted.stats?.totalClasses ?? 0);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // fetchAdminProductWorkspace returns null only when the request failed (HUI-042).
  const [workspaceError, setWorkspaceError] = useState('');
  const load = useCallback(async () => {
    setWorkspaceError('');
    const cached = getCachedAdminProductWorkspace();
    if (cached) {
      const scope = buildSchoolAdminProductScope(cached);
      setProductScope(scope);
      setClassCount(cached.classes?.length ?? 0);
      setLoading(false);
    } else {
      setLoading(true);
    }

    // Soft refresh when warm - keep coalesce; avoid racing paths prefetch with refresh:true.
    const workspacePromise = fetchAdminProductWorkspace();
    const statsPromise = apiFetch<{ data?: DashboardStats }>('/api/admin/dashboard/stats');

    const workspace = await workspacePromise;
    setLoading(false);
    if (workspace) {
      setProductScope(buildSchoolAdminProductScope(workspace));
      setClassCount(workspace.classes?.length ?? 0);
    } else if (!cached) {
      // keep any cached programs on screen; stats and banners below still load
      setWorkspaceError('Could not load your licensed programs. Check your connection and try again.');
    }

    const statsRes = await statsPromise;
    const body = statsRes.data as { data?: DashboardStats };
    const nextStats = body?.data ?? {};
    setStats(nextStats);
    setClassCount(workspace?.classes?.length ?? nextStats.totalClasses ?? 0);

    // never persist a failed workspace read over the last good one
    if (workspace) {
      void persistAdminHomeScreenCache({
        workspace,
        stats: nextStats,
      });
    }

    void refreshBanners();

    const { fetchAdminLearningPaths } = await import('@/src/lib/admin-api');
    void fetchAdminLearningPaths().catch(() => {});
    prefetchPathsBrowseData('admin');
  }, [refreshBanners]);

  useEffect(() => {
    void load();
  }, [load]);

  const welcomeName = adminWelcomeName(user?.schoolName, user?.fullName, user?.username);

  const assignedProducts = useMemo(
    () =>
      sortLicensedProductsByCatalogOrder(
        assignedProductsFromScope(productScope).map((product) => ({
          productCode: product.productCode,
          productName: product.productName,
          structureType: product.structureType,
          posterUrl: product.posterUrl,
          posterCacheKey: product.posterUrl || product.updatedAt,
          sortOrder: product.sortOrder,
        })),
      ),
    [productScope],
  );

  const schoolHasAbacus = useMemo(
    () =>
      assignedProducts.some((product) =>
        isAbacusProductRef(product.productCode, product.productName),
      ),
    [assignedProducts],
  );

  const { myPrograms, unsubscribedPrograms, vocationalCourses, edutalks } = useMemo(() => {
    const tiles = buildDashboardProgramTiles(assignedProducts, {
      includeAbacus: schoolHasAbacus,
      activeCatalogProducts: productScope?.catalogProducts ?? null,
    });
    return {
      myPrograms: tiles.myPrograms,
      // Keep Abacus out of the “not yet licensed” rail when the school has it.
      unsubscribedPrograms: tiles.unsubscribedPrograms.filter(
        (tile) => !isAbacusProductRef(tile.key, tile.name),
      ),
      vocationalCourses: tiles.vocationalCourses,
      edutalks: tiles.edutalks,
    };
  }, [assignedProducts, productScope?.catalogProducts, schoolHasAbacus]);

  const bannerSlides = useMemo(
    () =>
      buildWelcomeBannerSlides(
        myPrograms,
        {
          onOpenPaths: () => openPathsBrowse(router, 'admin'),
          onOpenProduct: (productCode) => navigateToLicensedProgram(router, 'admin', productCode, user),
        },
        { feed: bannerFeed },
      ),
    [myPrograms, router, bannerFeed],
  );

  // Paint the shell immediately; My Programs shows a skeleton until data lands.
  const programsLoading = loading && myPrograms.length === 0;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[styles.scroll, { paddingBottom: tabBarInset + dsSpacing['6'] }]}
      showsVerticalScrollIndicator={false}
    >
      {workspaceError ? <LoadErrorView message={workspaceError} onRetry={() => void load()} /> : null}
      <StreamingDashboardShell
        welcomeName={welcomeName}
        roleCaption="School admin - students, teachers & learning library"
        slides={bannerSlides}
        myPrograms={myPrograms}
        programsLoading={programsLoading}
        vocationalCourses={vocationalCourses}
        edutalks={edutalks}
        centurySkillsPrograms={unsubscribedPrograms}
        onOpenPaths={() => openPathsBrowse(router, 'admin')}
        onOpenVideo={(contentId, productCode) =>
          navigateToPathsContent(router, 'admin', contentId, productCode)
        }
        onOpenProduct={(productCode) => {
          if (!productCode) {
            openPathsBrowse(router, 'admin');
            return;
          }
          navigateToLicensedProgram(router, 'admin', productCode, user);
        }}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STREAMING_BG },
  scroll: {},
});
