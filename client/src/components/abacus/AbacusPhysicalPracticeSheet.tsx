import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AbacusQuestionText } from '@/components/abacus/AbacusQuestionText';
import type { AbacusQuestionItem } from '@/lib/abacus-api';
import { sanitizeDecimalAnswerInput } from '@/lib/abacus-practice-utils';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { cn } from '@/lib/utils';

type Props = {
  questions: AbacusQuestionItem[];
  answers: string[];
  allowDecimalAnswers?: boolean;
  onChangeAnswer: (index: number, value: string) => void;
  onSubmit: () => void;
  onClear: () => void;
  busy?: boolean;
};

function PhysicalProblemCard({
  question,
  questionNumber,
  value,
  onChange,
  allowDecimalAnswers,
  compact,
}: {
  question: AbacusQuestionItem;
  questionNumber: number;
  value: string;
  onChange: (value: string) => void;
  allowDecimalAnswers?: boolean;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex h-full flex-col rounded-xl border-2 border-slate-200 bg-[#f8fafc]',
        compact ? 'min-h-[120px] gap-1 p-2.5' : 'min-h-[130px] gap-1.5 p-2.5',
      )}
    >
      <p className={cn('abacus-q-label font-bold', compact ? 'text-[10px]' : 'text-xs')}>
        Q{questionNumber}
      </p>
      <AbacusQuestionText
        question={question}
        variant={compact ? 'dense' : 'compact'}
        align="right"
      />
      <Input
        value={value}
        onChange={(e) =>
          onChange(
            allowDecimalAnswers
              ? sanitizeDecimalAnswerInput(e.target.value)
              : e.target.value.replace(/[^\d]/g, ''),
          )
        }
        inputMode={allowDecimalAnswers ? 'decimal' : 'numeric'}
        placeholder={allowDecimalAnswers ? 'e.g. 12.5' : 'Answer'}
        className={cn(
          'mt-auto font-bold',
          compact ? 'min-h-9 text-sm' : 'min-h-10 text-lg',
        )}
      />
    </div>
  );
}

/** All physical-practice questions on one full-viewport exercise sheet. */
export function AbacusPhysicalPracticeSheet({
  questions,
  answers,
  allowDecimalAnswers = false,
  onChangeAnswer,
  onSubmit,
  onClear,
  busy,
}: Props) {
  const desktop = isDesktopApp();

  return (
    <div className="abacus-physical-sheet">
      <p
        className={cn(
          'abacus-q-number font-bold',
          desktop ? 'mb-3 text-sm' : 'mb-4 text-base',
        )}
      >
        Exercise Sheet · {questions.length} questions
        {allowDecimalAnswers ? ' · decimals allowed' : ''}
      </p>
      <div
        className={cn(
          'abacus-physical-sheet__grid',
          desktop
            ? 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6'
            : 'flex flex-wrap gap-2.5',
        )}
      >
        {questions.map((q, i) => (
          <div
            key={q.index ?? i}
            className={desktop ? 'min-w-0' : 'min-w-[148px] flex-[1_1_48%]'}
          >
            <PhysicalProblemCard
              question={q}
              questionNumber={i + 1}
              value={answers[i] ?? ''}
              allowDecimalAnswers={allowDecimalAnswers}
              compact={desktop}
              onChange={(v) => onChangeAnswer(i, v)}
            />
          </div>
        ))}
      </div>
      <div
        className={cn(
          'mt-auto flex flex-wrap items-center justify-center gap-3 border-t',
          desktop ? 'mt-4 pt-4' : 'mt-5 pt-4',
        )}
      >
        <Button
          type="button"
          className="rounded-lg bg-amber-500 font-semibold hover:bg-amber-600"
          onClick={onSubmit}
          disabled={busy}
        >
          {busy ? 'Checking…' : 'Check Answers'}
        </Button>
        <Button type="button" variant="secondary" className="rounded-lg font-semibold" onClick={onClear}>
          Clear Answers
        </Button>
      </div>
    </div>
  );
}
