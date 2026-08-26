/** Academic stream / subject-combination options for OMR + product catalog (web, mobile, desktop EXE). */
export const ACADEMIC_STREAM_OPTIONS = ['M', 'MP', 'MBIC', 'MBIPC', 'MPC', 'MBC'] as const;

export type AcademicStream = (typeof ACADEMIC_STREAM_OPTIONS)[number];

/** Human-readable labels for dropdowns (code stays the short form). */
export const ACADEMIC_STREAM_LABELS: Record<AcademicStream, string> = {
  M: 'M — Maths',
  MP: 'MP — Maths Physics',
  MBIC: 'MBIC — Maths Biology Intermediate Combined',
  MBIPC: 'MBIPC — Maths Biology Physics Chemistry',
  MPC: 'MPC — Maths Physics Chemistry',
  MBC: 'MBC — Maths Biology Chemistry',
};

/**
 * Subject letters that must be licensed for a stream to show.
 * "I" in MBIC/MBIPC is acronym-only (Intermediate), not a catalog subject.
 */
const STREAM_LETTERS: Record<AcademicStream, string[]> = {
  M: ['M'],
  MP: ['M', 'P'],
  MBIC: ['M', 'B', 'C'],
  MBIPC: ['M', 'B', 'P', 'C'],
  MPC: ['M', 'P', 'C'],
  MBC: ['M', 'B', 'C'],
};

const SUBJECT_LETTER_ALIASES: Record<string, string[]> = {
  M: ['m', 'maths', 'math', 'mathematics'],
  P: ['p', 'physics'],
  C: ['c', 'chemistry'],
  B: ['b', 'biology'],
  I: ['i', 'intermediate'],
};

export function academicStreamLabel(code: string): string {
  const key = normalizeAcademicStream(code) as AcademicStream;
  return ACADEMIC_STREAM_LABELS[key] || code;
}

export function normalizeAcademicStream(value?: string | null): string {
  const raw = String(value || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
  if (!raw || raw === 'GENERAL') return '';
  const head = raw.split(/[—–\-]/)[0].trim().toUpperCase();
  if ((ACADEMIC_STREAM_OPTIONS as readonly string[]).includes(head)) return head;
  if ((ACADEMIC_STREAM_OPTIONS as readonly string[]).includes(raw)) return raw;
  return head || raw;
}

function plainSubjectKey(value: string) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function lettersFromLicenseToken(token: string): Set<string> {
  const stream = normalizeAcademicStream(token) as AcademicStream;
  if (STREAM_LETTERS[stream]) return new Set(STREAM_LETTERS[stream]);
  const key = plainSubjectKey(token);
  const letters = new Set<string>();
  if (!key) return letters;
  for (const [letter, aliases] of Object.entries(SUBJECT_LETTER_ALIASES)) {
    // Exact alias match only — never substring (e.g. "c" inside "physics").
    if (aliases.some((a) => key === a)) letters.add(letter);
  }
  return letters;
}

/**
 * null = unrestricted (no subject tags on school license).
 * Otherwise only the stream codes the school may use for that product/class.
 */
export function allowedAcademicStreamsFromLicense(
  licensedSubjects?: string[] | null,
): Set<string> | null {
  if (!licensedSubjects?.length) return null;

  const allowed = new Set<string>();
  const individualLetters = new Set<string>();

  for (const raw of licensedSubjects) {
    const stream = normalizeAcademicStream(raw);
    const headKey = plainSubjectKey(String(raw).split(/[—–\-]/)[0] || '');
    const isDirectStreamCode =
      (ACADEMIC_STREAM_OPTIONS as readonly string[]).includes(stream) &&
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

export function filterAcademicStreamOptions(licensedSubjects?: string[] | null): AcademicStream[] {
  const allowed = allowedAcademicStreamsFromLicense(licensedSubjects);
  if (allowed == null) return [...ACADEMIC_STREAM_OPTIONS];
  return ACADEMIC_STREAM_OPTIONS.filter((s) => allowed.has(s));
}

export function isOmrStreamLicensedForSchool(
  streamOrSubject?: string | null,
  licensedSubjects?: string[] | null,
): boolean {
  if (!licensedSubjects?.length) return true;
  const raw = String(streamOrSubject || '').trim();
  if (!raw || raw.toUpperCase() === 'GENERAL') return true;

  const stream = normalizeAcademicStream(raw);
  const allowedStreams = allowedAcademicStreamsFromLicense(licensedSubjects);

  // Stream codes (MPC, MBIPC, …): exact combination only — not subsets.
  // Maths+Biology+Physics+Chemistry → MBIPC only (not also MPC).
  if ((ACADEMIC_STREAM_OPTIONS as readonly string[]).includes(stream)) {
    return Boolean(allowedStreams && allowedStreams.has(stream));
  }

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
  return false;
}

export function isAcademicStreamCode(value?: string | null): boolean {
  const stream = normalizeAcademicStream(value);
  return (ACADEMIC_STREAM_OPTIONS as readonly string[]).includes(stream);
}

/** Options for OMR assignment second dropdown: academic streams only. */
export function buildOmrAssignmentOptions(
  catalogTags: string[],
  opts?: { includeStreamFallback?: boolean },
): { value: string; label: string; kind: 'stream' }[] {
  const seen = new Set<string>();
  const out: { value: string; label: string; kind: 'stream' }[] = [];
  const add = (value: string) => {
    const trimmed = String(value || '').trim();
    if (!trimmed || !isAcademicStreamCode(trimmed)) return;
    const key = normalizeAcademicStream(trimmed);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({
      value: key,
      label: academicStreamLabel(key),
      kind: 'stream',
    });
  };

  for (const tag of catalogTags || []) add(tag);

  if (opts?.includeStreamFallback) {
    for (const s of ACADEMIC_STREAM_OPTIONS) add(s);
  }

  return out;
}
