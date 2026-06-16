import { loadAdminAssignedLearningPathContents } from './adminLearningPathContent.js';

/** Keep only period rows whose content is licensed/assigned for this school admin. */
export async function filterProductPeriodsForSchoolAdmin(adminId, periods = []) {
  if (!adminId || !Array.isArray(periods) || !periods.length) return [];

  const allowed = await loadAdminAssignedLearningPathContents(adminId);
  const allowedSet = new Set(allowed.map((row) => String(row._id)));

  const filterContents = (items = []) =>
    items.filter((item) => allowedSet.has(String(item.id || item._id)));

  return periods
    .map((period) => {
      const subtopics = (period.subtopics || [])
        .map((st) => {
          const contents = filterContents(st.contents || []);
          return {
            ...st,
            contents,
            contentCount: contents.length,
          };
        })
        .filter((st) => st.contents.length > 0);

      const legacyContents = filterContents(period.contents || []);
      const contents = subtopics.length
        ? subtopics.flatMap((st) => st.contents)
        : legacyContents;

      return {
        ...period,
        subtopics,
        contents,
        contentCount: contents.length,
      };
    })
    .filter((period) => period.contents.length > 0);
}
