const priority = ['mathematics', 'physics', 'chemistry', 'biology'];
const aliases = { math: 'mathematics', maths: 'mathematics', mathematics: 'mathematics',
  phy: 'physics', physics: 'physics', chem: 'chemistry', chemistry: 'chemistry', bio: 'biology', biology: 'biology' };
const score = value => Math.round((Number(value) || 0) * 100);

export function rankingScores(row) {
  const subjects = {};
  for (const [label, marks] of Object.entries(row.subjectMarks || row.marks || {})) {
    const key = aliases[label.trim().toLowerCase().replace(/[.\s_-]+/g, '')];
    if (key) subjects[key] = (subjects[key] || 0) + score(typeof marks === 'object' ? marks?.obtained : marks);
  }
  return [score(row.marksObtained ?? row.total), ...priority.map(subject => subjects[subject] || 0)];
}

export function compareOmrRank(a, b) {
  const left = rankingScores(a), right = rankingScores(b);
  for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return right[i] - left[i];
  return 0;
}

/** Competition ranks: equal total and four subject scores share a rank;
 * the next position is skipped (1, 1, 3). No name/date/roll tie-breaker. */
export function rankOmrEntries(entries) {
  let rank = 0;
  const sorted = [...entries].sort(compareOmrRank);
  return sorted.map((row, index) => {
    if (index === 0 || compareOmrRank(sorted[index - 1], row) !== 0) rank = index + 1;
    return { ...row, rank };
  });
}

export function normalizeOmrState(state) {
  const normalized = String(state || '').trim().toUpperCase().replace(/[._-]+/g, ' ').replace(/\s+/g, ' ');
  const aliases = { TS: 'TELANGANA', TG: 'TELANGANA', AP: 'ANDHRA PRADESH',
    KA: 'KARNATAKA', TN: 'TAMIL NADU', MH: 'MAHARASHTRA', UP: 'UTTAR PRADESH',
    'ORISSA': 'ODISHA', 'UTTARANCHAL': 'UTTARAKHAND' };
  return aliases[normalized] || normalized;
}

/** Rank the full eligible population before filtering which rows a viewer can see. */
export function rankOmrScopes(entries) {
  const national = rankOmrEntries(entries.map((row, index) => ({ ...row, _scopeKey: index,
    state: normalizeOmrState(row.state) || null })));
  const ranks = { rankSchool: new Map(), rankState: new Map() };
  for (const [field, keyOf] of [
    ['rankSchool', row => String(row.schoolAdminId || '')], ['rankState', row => row.state],
  ]) {
    const groups = new Map();
    for (const row of national) {
      const key = keyOf(row);
      if (!key) continue;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    for (const group of groups.values()) for (const row of rankOmrEntries(group)) ranks[field].set(row._scopeKey, row.rank);
  }
  return national.map(({ _scopeKey, ...row }) => ({ ...row, rankNational: row.rank,
    rankSchool: ranks.rankSchool.get(_scopeKey) ?? null, rankState: ranks.rankState.get(_scopeKey) ?? null }));
}

export function rankOmrSchools(entries) {
  const groups = new Map();
  for (const row of entries) {
    const id = String(row.schoolAdminId || '');
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  const schools = [...groups.entries()].map(([schoolAdminId, rows]) => {
    const averagePercentage = Math.round(rows.reduce((sum, row) => sum + Number(row.percentage || 0), 0) / rows.length * 100) / 100;
    return { schoolAdminId, schoolName: rows[0].schoolName || 'School', state: rows[0].state,
      sheetsCount: rows.length, averagePercentage, marksObtained: averagePercentage,
      topper: rankOmrEntries(rows)[0] || null };
  });
  return rankOmrScopes(schools).map(({ marksObtained, rankSchool, ...row }) => row);
}
