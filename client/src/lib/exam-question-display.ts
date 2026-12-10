/** Normalize MCQ options from API (object, string, or legacy shapes). */
export type DisplayOption = {
  label: string;
  text: string;
  image?: string;
  isCorrect: boolean;
};

export function normalizeQuestionOptions(
  options: unknown[] | undefined,
  correctAnswer?: unknown,
): DisplayOption[] {
  if (!Array.isArray(options) || options.length === 0) return [];

  const correctTexts = new Set<string>();
  if (Array.isArray(correctAnswer)) {
    correctAnswer.forEach((a) => correctTexts.add(String(a).trim().toLowerCase()));
  } else if (correctAnswer !== undefined && correctAnswer !== null && correctAnswer !== '') {
    correctTexts.add(String(correctAnswer).trim().toLowerCase());
  }

  return options
    .map((opt, index) => {
      let text = '';
      let image = '';
      let isCorrect = false;

      if (typeof opt === 'string') {
        text = opt.trim();
      } else if (opt && typeof opt === 'object') {
        const row = opt as { text?: string; option?: string; image?: string; isCorrect?: boolean };
        text = String(row.text ?? row.option ?? '').trim();
        image = String(row.image || '').trim();
        isCorrect = Boolean(row.isCorrect);
      }

      if (!isCorrect && text && correctTexts.has(text.toLowerCase())) {
        isCorrect = true;
      }

      return {
        label: String.fromCharCode(65 + index),
        text,
        image: image || undefined,
        isCorrect,
      };
    })
    .filter((opt) => opt.text.length > 0 || Boolean(opt.image));
}
