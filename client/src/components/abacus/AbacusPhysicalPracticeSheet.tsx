import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AbacusQuestionText } from '@/components/abacus/AbacusQuestionText';
import type { AbacusQuestionItem } from '@/lib/abacus-api';
import { sanitizeDecimalAnswerInput } from '@/lib/abacus-practice-utils';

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
}: {
  question: AbacusQuestionItem;
  questionNumber: number;
  value: string;
  onChange: (value: string) => void;
  allowDecimalAnswers?: boolean;
}) {
  return (
    <div className="flex min-h-[130px] flex-1 flex-col gap-1.5 rounded-xl border-2 border-slate-200 bg-[#f8fafc] p-2.5">
      <p className="text-xs font-bold text-slate-500">Q{questionNumber}</p>
      <AbacusQuestionText question={question} variant="compact" align="right" />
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
        className="mt-auto min-h-10 text-lg font-bold"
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
  return (
    <div className="px-4 pb-8 pt-4">
      <p className="mb-4 text-base font-bold text-[#0b1f3a]">
        Exercise Sheet · {questions.length} questions
        {allowDecimalAnswers ? ' · decimals allowed' : ''}
      </p>
      <div className="flex flex-wrap gap-2.5">
        {questions.map((q, i) => (
          <div key={q.index ?? i} className="min-w-[148px] flex-[1_1_48%]">
            <PhysicalProblemCard
              question={q}
              questionNumber={i + 1}
              value={answers[i] ?? ''}
              allowDecimalAnswers={allowDecimalAnswers}
              onChange={(v) => onChangeAnswer(i, v)}
            />
          </div>
        ))}
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-3 border-t pt-4">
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
