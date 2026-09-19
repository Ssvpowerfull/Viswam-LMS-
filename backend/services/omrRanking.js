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
