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

export function academicStreamLabel(code: string): string {
  const key = String(code || '').trim().toUpperCase() as AcademicStream;
  return ACADEMIC_STREAM_LABELS[key] || code;
}
