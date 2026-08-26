/**
 * Academic stream / subject-combination codes for OMR + IIT-style product licenses.
 * Keep labels in sync with client/src/lib/academic-streams.ts and mobile/src/lib/academic-streams.ts.
 */
export const ACADEMIC_STREAM_OPTIONS = ['M', 'MP', 'MBIC', 'MBIPC', 'MPC', 'MBC'];

export const ACADEMIC_STREAM_LABELS = {
  M: 'M — Maths',
  MP: 'MP — Maths Physics',
  MBIC: 'MBIC — Maths Biology Intermediate Combined',
  MBIPC: 'MBIPC — Maths Biology Physics Chemistry',
  MPC: 'MPC — Maths Physics Chemistry',
  MBC: 'MBC — Maths Biology Chemistry',
};

/**
 * Subject letters that must be licensed for a stream to show.
 * "I" in MBIC/MBIPC is acronym-only (Intermediate), not a catalog subject —
 * school licenses store Maths/Biology/Physics/Chemistry, never Intermediate.
 */
const STREAM_LETTERS = {
  M: ['M'],
  MP: ['M', 'P'],
  MBIC: ['M', 'B', 'C'],
  MBIPC: ['M', 'B', 'P', 'C'],
  MPC: ['M', 'P', 'C'],
  MBC: ['M', 'B', 'C'],
};

const SUBJECT_LETTER_ALIASES = {
  M: ['m', 'maths', 'math', 'mathematics'],
  P: ['p', 'physics'],
  C: ['c', 'chemistry'],
  B: ['b', 'biology'],
  I: ['i', 'intermediate'],
};

export function normalizeAcademicStream(value) {
  const raw = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!raw || raw === 'GENERAL') return '';
  // Accept "MPC — Maths Physics Chemistry" style labels → MPC
  const head = raw.split(/[—–\-]/)[0].trim().toUpperCase();
  if (ACADEMIC_STREAM_OPTIONS.includes(head)) return head;
  if (ACADEMIC_STREAM_OPTIONS.includes(raw)) return raw;
  return head || raw;
}

function plainSubjectKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function lettersFromLicenseToken(token) {
  const stream = normalizeAcademicStream(token);
  if (STREAM_LETTERS[stream]) return new Set(STREAM_LETTERS[stream]);

  const key = plainSubjectKey(token);
  if (!key) return new Set();
  const letters = new Set();
  for (const [letter, aliases] of Object.entries(SUBJECT_LETTER_ALIASES)) {
    // Exact alias match only — never substring (e.g. "c" inside "physics").
    if (aliases.some((a) => key === a)) letters.add(letter);
  }
  return letters;
}

/**
 * Expand school-licensed subject tags into allowed stream codes.
 * - Direct stream codes (MPC, MP, …) are included as-is (no subset expansion).
 * - Individual subject names (Maths, Physics, …) unlock the one combination whose
 *   letters exactly match the licensed set (e.g. Maths+Physics+Chemistry → MPC only;
 *   Maths+Biology+Physics+Chemistry → MBIPC only — not MPC as a subset).
 * @param {string[]|null|undefined} licensedSubjects null/empty = all streams allowed
 * @returns {Set<string>|null} null means unrestricted
 */
export function allowedAcademicStreamsFromLicense(licensedSubjects) {
  if (!licensedSubjects || !Array.isArray(licensedSubjects) || !licensedSubjects.length) {
    return null;
  }

  const allowed = new Set();
  const individualLetters = new Set();

  for (const raw of licensedSubjects) {
    const stream = normalizeAcademicStream(raw);
    const headKey = plainSubjectKey(String(raw).split(/[—–\-]/)[0] || '');
    const isDirectStreamCode =
      ACADEMIC_STREAM_OPTIONS.includes(stream) &&
      (headKey === plainSubjectKey(stream) || plainSubjectKey(raw) === plainSubjectKey(stream));

    if (isDirectStreamCode) {
      allowed.add(stream);
      continue;
    }

    for (const letter of lettersFromLicenseToken(raw)) {
      individualLetters.add(letter);
    }
  }

  if (individualLetters.size) {
    for (const code of ACADEMIC_STREAM_OPTIONS) {
      const need = STREAM_LETTERS[code] || [];
      if (!need.length) continue;
      const needSet = new Set(need);
      if (needSet.size !== individualLetters.size) continue;
      if (![...needSet].every((letter) => individualLetters.has(letter))) continue;
      allowed.add(code);
    }
  }

  return allowed.size ? allowed : new Set();
}

/**
 * @param {string} streamOrSubject assessment.stream or assessment.subject
 * @param {string[]|null|undefined} licensedSubjects from classLicenses.subjects
 */
export function isOmrStreamLicensedForSchool(streamOrSubject, licensedSubjects) {
  if (!licensedSubjects || !Array.isArray(licensedSubjects) || !licensedSubjects.length) {
    return true; // no subject restriction on license
  }
  const raw = String(streamOrSubject || '').trim();
  if (!raw || raw.toUpperCase() === 'GENERAL') return true; // legacy papers

  const stream = normalizeAcademicStream(raw);
  const allowedStreams = allowedAcademicStreamsFromLicense(licensedSubjects);

  // Stream codes (MPC, MBIPC, …): exact combination only.
  // Maths+Physics+Chemistry+Biology → MBIPC only — not also MPC/MP as subsets.
  if (ACADEMIC_STREAM_OPTIONS.includes(stream)) {
    return Boolean(allowedStreams && allowedStreams.has(stream));
  }

  // Catalog / individual subject name match (e.g. Mathematics, Physics, EEL topic).
  const wantKeys = new Set(
    [plainSubjectKey(raw), plainSubjectKey(String(raw).split(/[—–\-]/)[0] || '')].filter(
      Boolean,
    ),
  );
  for (const lic of licensedSubjects) {
    const licRaw = String(lic || '').trim();
    if (!licRaw) continue;
    const licKeys = [
      plainSubjectKey(licRaw),
      plainSubjectKey(String(licRaw).split(/[—–\-]/)[0] || ''),
      plainSubjectKey(normalizeAcademicStream(licRaw)),
    ].filter(Boolean);
    if (licKeys.some((k) => wantKeys.has(k))) return true;
  }

  // Single-subject papers: show if any licensed letter overlaps (e.g. Physics).
  const wantLetters = lettersFromLicenseToken(raw);
  const licensedLetters = new Set();
  for (const lic of licensedSubjects) {
    for (const letter of lettersFromLicenseToken(lic)) licensedLetters.add(letter);
  }
  if (wantLetters.size && licensedLetters.size) {
    return [...wantLetters].some((letter) => licensedLetters.has(letter));
  }

  return false;
}

export function filterAcademicStreamOptions(licensedSubjects) {
  const allowed = allowedAcademicStreamsFromLicense(licensedSubjects);
  if (allowed == null) return [...ACADEMIC_STREAM_OPTIONS];
  return ACADEMIC_STREAM_OPTIONS.filter((s) => allowed.has(s));
}

/** True when value is one of the fixed academic stream combination codes. */
export function isAcademicStreamCode(value) {
  const stream = normalizeAcademicStream(value);
  return ACADEMIC_STREAM_OPTIONS.includes(stream);
}
