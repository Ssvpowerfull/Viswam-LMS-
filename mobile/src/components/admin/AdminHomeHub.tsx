import { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import {
  buildWelcomeBannerSlides,
  StreamingDashboardShell,
} from '@/src/components/dashboard/StreamingDashboardShell';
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
import {
  navigateToPathsContent,
  navigateToPathsProduct,
  openPathsBrowse,
} from '@/src/lib/paths-navigation';
import { type TeacherProductScope } from '@/src/lib/teacher-api';
import { STREAMING_BG } from '@/src/theme/streaming';
import { spacing as dsSpacing } from '@/src/design-system/tokens/spacing';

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
  const { user, signOut } = useAuth();
  const cachedWorkspace = getCachedAdminProductWorkspace();
  const [loading, setLoading] = useState(() => !cachedWorkspace);
  const [stats, setStats] = useState<DashboardStats>({});
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(
    () => (cachedWorkspace ? buildSchoolAdminProductScope(cachedWorkspace) : null),
  );
  const [classCount, setClassCount] = useState(() => cachedWorkspace?.classes?.length ?? 0);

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

  const load = useCallback(async () => {
    const cached = getCachedAdminProductWorkspace();
    if (cached) {
      const scope = buildSchoolAdminProductScope(cached);
      setProductScope(scope);
      setClassCount(cached.classes?.length ?? 0);
      setLoading(false);
    } else {
      setLoading(true);
    }

    const workspacePromise = fetchAdminProductWorkspace(cached ? { refresh: true } : undefined);
    const statsPromise = apiFetch<{ data?: DashboardStats }>('/api/admin/dashboard/stats');

    const workspace = await workspacePromise;
    const scope = buildSchoolAdminProductScope(workspace);
    setProductScope(scope);
    setClassCount(workspace?.classes?.length ?? 0);
    setLoading(false);

    const statsRes = await statsPromise;
    const body = statsRes.data as { data?: DashboardStats };
    const nextStats = body?.data ?? {};
    setStats(nextStats);
    setClassCount(workspace?.classes?.length ?? nextStats.totalClasses ?? 0);

    void persistAdminHomeScreenCache({
      workspace,
      stats: nextStats,
    });

    const { fetchAdminLearningPaths } = await import('@/src/lib/admin-api');
    void fetchAdminLearningPaths().catch(() => {});
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const productCount = productScope?.products?.length ?? 0;
  const welcomeName = adminWelcomeName(user?.schoolName, user?.fullName, user?.username);
  const studentCount = stats.totalStudents ?? 0;
  const teacherCount = stats.totalTeachers ?? 0;
  const resolvedClassCount = classCount || (stats.totalClasses ?? 0);

  const assignedProducts = useMemo(
    () =>
      (productScope?.products || [])
        .filter((product) => !isAbacusProductRef(product.productCode, product.productName))
        .map((product) => ({
          productCode: product.productCode,
          productName: product.productName,
          structureType: product.structureType,
          posterUrl: product.posterUrl,
          posterCacheKey: product.posterUrl || product.updatedAt,
        })),
    [productScope],
  );

  const { myPrograms, unsubscribedPrograms } = useMemo(() => {
    const tiles = buildDashboardProgramTiles(assignedProducts);
    const withoutAbacus = <T extends { key?: string; productCode?: string; name?: string }>(
      rows: T[],
    ) => rows.filter((row) => !isAbacusProductRef(row.productCode || row.key || '', row.name));
    return {
      myPrograms: withoutAbacus(tiles.myPrograms),
      unsubscribedPrograms: withoutAbacus(tiles.unsubscribedPrograms),
    };
  }, [assignedProducts]);

  const bannerSlides = useMemo(
    () => buildWelcomeBannerSlides(myPrograms, { onOpenPaths: () => openPathsBrowse(router, 'admin') }),
    [myPrograms, router],
  );

  const handleLogout = async () => {
    await signOut();
    router.replace('/login');
  };

  if (loading && !productScope) return <LoadingView label="Loading dashboard…" />;

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={styles.scroll}
      showsVerticalScrollIndicator={false}
    >
      <StreamingDashboardShell
        welcomeName={welcomeName}
        roleCaption="School admin — students, teachers & learning library"
        slides={bannerSlides}
        myPrograms={myPrograms}
        centurySkillsPrograms={unsubscribedPrograms}
        onLogout={() => void handleLogout()}
        onOpenPaths={() => openPathsBrowse(router, 'admin')}
        onOpenVideo={(contentId, productCode) =>
          navigateToPathsContent(router, 'admin', contentId, productCode)
        }
        onOpenProduct={(productCode) => navigateToPathsProduct(router, 'admin', productCode)}
        statsLine={`${productCount} products · ${studentCount} students · ${teacherCount} teachers · ${resolvedClassCount} classes`}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STREAMING_BG },
  scroll: { paddingBottom: dsSpacing['10'] },
});
