import { invalidateAdminContentCache } from '@/src/lib/admin-api';
import { invalidateAbacusPortalProfileCache } from '@/src/lib/abacus/portal';
import { invalidateDashboardBannersCache } from '@/src/lib/dashboard-banners';
import { invalidateStudentExamsCache } from '@/src/lib/exam-api';
import { invalidateOttCatalogCache } from '@/src/lib/ott-api';
import { resetLicensedPathTopicFoldersFetchState } from '@/src/lib/path-topic-folders';
import { clearLicensedPathTopicFoldersCache } from '@/src/lib/path-topic-folders-cache';
import { resetPathsCatalogFreshness } from '@/src/lib/paths-catalog-freshness';
import { resetPathsPrefetchState } from '@/src/lib/paths-prefetch';
import { invalidatePeriodsCache } from '@/src/lib/periods';
import { setScreenCacheOwner } from '@/src/lib/screen-cache';
import { clearSchoolAdminsCache } from '@/src/lib/super-admin/admins';
import { clearProductsCache } from '@/src/lib/super-admin/products';
import { clearDashboardBootstrapCache } from '@/src/lib/student';
import { invalidateTeacherContentCache } from '@/src/lib/teacher-api';

/** Clear role-scoped content caches so the next login cannot reuse another user's data. */
export async function clearSessionContentCaches(): Promise<void> {
  setScreenCacheOwner(null);
  resetPathsPrefetchState();
  resetPathsCatalogFreshness();
  resetLicensedPathTopicFoldersFetchState();
  invalidateStudentExamsCache();
  invalidateDashboardBannersCache();
  invalidateOttCatalogCache();
  invalidatePeriodsCache();
  invalidateAbacusPortalProfileCache();
  clearProductsCache();
  clearSchoolAdminsCache();
  await Promise.all([
    invalidateTeacherContentCache(),
    invalidateAdminContentCache(),
    clearDashboardBootstrapCache(),
    clearLicensedPathTopicFoldersCache(),
  ]);
}
