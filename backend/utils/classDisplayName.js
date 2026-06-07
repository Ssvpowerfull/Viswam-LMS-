/** Human-readable class label; include school when available to avoid legacy name collisions. */
export function classDisplayName(classNumber, section = 'A', schoolName = '') {
  const num = String(classNumber ?? '').trim();
  const sec = String(section ?? 'A').trim().toUpperCase() || 'A';
  const label = sec === 'A' ? `Class ${num}` : `Class ${num}-${sec}`;
  const school = String(schoolName ?? '').trim();
  return school ? `${school} · ${label}` : label;
}
