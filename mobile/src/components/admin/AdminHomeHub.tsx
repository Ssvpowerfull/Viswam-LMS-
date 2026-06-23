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
  fetchAdminProductWorkspace,
  getCachedAdminProductWorkspace,
  buildSchoolAdminProductScope,
} from '@/src/lib/admin-api';
import { buildDashboardProgramTiles } from '@/src/lib/product-catalog';
import { fetchRecentPathVideos } from '@/src/lib/learning-paths-catalog';
import { type OttCatalogItem } from '@/src/lib/ott-api';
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
  const [recentVideos, setRecentVideos] = useState<OttCatalogItem[]>([]);
  const [recentVideosLoading, setRecentVideosLoading] = useState(true);

  const load = useCallback(async () => {
    setRecentVideosLoading(true);
    const [statsRes, workspace, videos] = await Promise.all([
      apiFetch<{ data?: DashboardStats }>('/api/admin/dashboard/stats'),
      fetchAdminProductWorkspace(),
      fetchRecentPathVideos('admin'),
    ]);
    const body = statsRes.data as { data?: DashboardStats };
    setStats(body?.data ?? {});
    setProductScope(buildSchoolAdminProductScope(workspace));
    setClassCount(workspace?.classes?.length ?? body?.data?.totalClasses ?? 0);
    setRecentVideos(videos);
    setRecentVideosLoading(false);
    setLoading(false);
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
      (productScope?.products || []).map((product) => ({
        productCode: product.productCode,
        productName: product.productName,
        structureType: product.structureType,
      })),
    [productScope],
  );

  const { myPrograms, allPrograms } = useMemo(
    () => buildDashboardProgramTiles(assignedProducts),
    [assignedProducts],
  );

  const bannerSlides = useMemo(
    () => buildWelcomeBannerSlides(myPrograms, { onOpenPaths: () => openPathsBrowse(router, 'admin') }),
    [myPrograms, router],
  );

  const handleLogout = async () => {
    await signOut();
    router.replace('/login');
  };

  if (loading) return <LoadingView label="Loading dashboard…" />;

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
        allPrograms={allPrograms}
        recentVideos={recentVideos}
        recentVideosLoading={recentVideosLoading}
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
