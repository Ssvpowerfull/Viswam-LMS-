import { loadAdminAssignedLearningPathContents } from './adminLearningPathContent.js';

/** Keep only period rows whose content is licensed/assigned for this school admin. */
export async function filterProductPeriodsForSchoolAdmin(adminId, periods = []) {
  if (!adminId || !Array.isArray(periods) || !periods.length) return [];

  const allowed = await loadAdminAssignedLearningPathContents(adminId);
  const allowedSet = new Set(allowed.map((row) => String(row._id)));

  return periods
    .map((period) => {
      const contents = (period.contents || []).filter((item) =>
        allowedSet.has(String(item.id || item._id)),
      );
      return {
        ...period,
        contents,
        contentCount: contents.length,
      };
    })
    .filter((period) => period.contents.length > 0);
}
