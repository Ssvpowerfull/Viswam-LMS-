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
        'flex flex-1 flex-col rounded-xl border-2 border-slate-200 bg-[#f8fafc]',
        compact ? 'min-h-[108px] gap-1 p-2' : 'min-h-[130px] gap-1.5 p-2.5',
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
          compact ? 'min-h-8 text-sm' : 'min-h-10 text-lg',
        )}
      />
    </div>
  );
}

/** All physical-practice questions on one scrollable exercise sheet. */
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
    <div className={cn(desktop ? 'px-3 pb-6 pt-2' : 'px-4 pb-8 pt-4')}>
      <p
        className={cn(
          'abacus-q-number font-bold',
          desktop ? 'mb-2 text-sm' : 'mb-4 text-base',
        )}
      >
        Exercise Sheet · {questions.length} questions
        {allowDecimalAnswers ? ' · decimals allowed' : ''}
      </p>
      <div
        className={cn(
          desktop
            ? 'grid grid-cols-3 gap-2'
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
          'flex flex-wrap items-center justify-center gap-3 border-t',
          desktop ? 'mt-3 pt-3' : 'mt-5 pt-4',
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
