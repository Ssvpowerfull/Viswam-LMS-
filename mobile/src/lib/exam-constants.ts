export type ExamType = 'weekend' | 'mains' | 'advanced' | 'practice';
export type ExamSubject = 'maths' | 'physics' | 'chemistry' | 'biology';

export const EXAM_TYPES: { value: ExamType; label: string }[] = [
  { value: 'mains', label: 'Mains' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'weekend', label: 'Weekend' },
  { value: 'practice', label: 'Practice' },
];

export const EXAM_SUBJECTS: { value: ExamSubject; label: string }[] = [
  { value: 'maths', label: 'Maths' },
  { value: 'physics', label: 'Physics' },
  { value: 'chemistry', label: 'Chemistry' },
  { value: 'biology', label: 'Biology' },
];

export const CLASS_FILTER_OPTIONS = ['6', '7', '8', '9', '10', '11', '12'] as const;

export function formatExamDatetime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseExamDatetime(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error('Date is required');
  const normalized = trimmed.includes('T') ? trimmed : trimmed.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) throw new Error(`Invalid date: ${value}`);
  return d.toISOString();
}
