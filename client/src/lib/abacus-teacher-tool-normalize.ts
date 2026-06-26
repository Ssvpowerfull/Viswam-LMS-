/** Normalize teacher-tool question text for parsing. */
export function normalizeTeacherInput(input: string): string {
  return input
    .toLowerCase()
    .replace(/plus/g, '+')
    .replace(/minus/g, '-')
    .replace(/times/g, '*')
    .replace(/dividedby/g, '/')
    .replace(/divided\s*by/g, '/')
    .replace(/div/g, '/')
    .replace(/[x×]/g, '*')
    .replace(/[÷]/g, '/')
    .replace(/\s+/g, '');
}
