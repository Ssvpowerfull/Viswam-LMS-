import { invalidateAdminContentCache } from '@/src/lib/admin-api';
import { invalidateDashboardBannersCache } from '@/src/lib/dashboard-banners';
import { invalidateStudentExamsCache } from '@/src/lib/exam-api';
import { clearLicensedPathTopicFoldersCache } from '@/src/lib/path-topic-folders-cache';
import { resetPathsCatalogFreshness } from '@/src/lib/paths-catalog-freshness';
import { resetPathsPrefetchState } from '@/src/lib/paths-prefetch';
import { clearDashboardBootstrapCache } from '@/src/lib/student';
import { invalidateTeacherContentCache } from '@/src/lib/teacher-api';

/** Clear role-scoped content caches so the next login cannot reuse another user's data. */
export async function clearSessionContentCaches(): Promise<void> {
  resetPathsPrefetchState();
  resetPathsCatalogFreshness();
  invalidateTeacherContentCache();
  invalidateAdminContentCache();
  invalidateStudentExamsCache();
  invalidateDashboardBannersCache();
  await Promise.all([clearDashboardBootstrapCache(), clearLicensedPathTopicFoldersCache()]);
}
