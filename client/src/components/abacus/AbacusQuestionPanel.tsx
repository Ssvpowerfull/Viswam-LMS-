import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AbacusQuestionText } from '@/components/abacus/AbacusQuestionText';
import type { AbacusQuestionItem } from '@/lib/abacus-api';
import { sanitizeDecimalAnswerInput } from '@/lib/abacus-practice-utils';

type Props = {
  question: AbacusQuestionItem;
  questionIndex: number;
  answer: number;
  onNext: () => void;
  isLast: boolean;
  busy?: boolean;
  timerLabel?: string | null;
  manualEntry?: boolean;
  allowDecimals?: boolean;
  manualAnswer?: string;
  onManualAnswerChange?: (value: string) => void;
  canSubmit?: boolean;
  variant?: 'default' | 'landscape';
};

export function AbacusQuestionPanel({
  question,
  questionIndex,
  answer,
  onNext,
  isLast,
  busy,
  timerLabel,
  manualEntry = false,
  allowDecimals = false,
  manualAnswer = '',
  onManualAnswerChange,
  canSubmit = true,
  variant = 'default',
}: Props) {
  const sorobanAnswerText = answer === 0 ? '' : String(answer);
  const isLandscape = variant === 'landscape';
  const answerInputClass = isLandscape
    ? 'mb-3 min-h-12 bg-emerald-50/80 text-center text-xl font-bold tracking-wide lg:text-2xl'
    : 'mb-3 min-h-11 bg-emerald-50/80 text-center text-lg font-bold tracking-wide';

  const timer = timerLabel ? (
    <div className="abacus-meta-chip abacus-meta-chip--timer mb-2 inline-flex rounded-full px-3 py-1.5 text-sm font-bold">
      {timerLabel}
    </div>
  ) : null;

  return (
    <div className={isLandscape ? 'flex flex-col' : 'flex flex-1 flex-col pt-1'}>
      {!isLandscape ? timer : null}

      {isLandscape ? (
        <>
          <div className="mb-1 flex items-baseline gap-1.5">
            <span className="abacus-q-label text-xs font-bold uppercase tracking-wide">Question</span>
            <span className="abacus-q-number text-lg font-extrabold">{questionIndex + 1}</span>
          </div>
          <div className="mb-3 mt-4 flex justify-end pr-1">
            <AbacusQuestionText question={question} variant="landscape" />
          </div>
        </>
      ) : (
        <div className="mb-3 flex min-h-[72px] items-start gap-3">
          <div className="min-w-[52px] shrink-0 pt-0.5">
            <p className="abacus-q-label text-[11px] font-bold">Question</p>
            <p className="abacus-q-number mt-0.5 text-lg font-extrabold">{questionIndex + 1}</p>
          </div>
          <div className="flex-1">
            <AbacusQuestionText question={question} />
          </div>
        </div>
      )}

      {isLandscape ? timer : null}

      {manualEntry ? (
        <>
          <p className="mb-1 text-[10px] font-semibold text-slate-500">
            {allowDecimals ? 'Type your answer (decimals allowed)' : 'Type your answer'}
          </p>
          <Input
            value={manualAnswer}
            onChange={(e) =>
              onManualAnswerChange?.(
                allowDecimals
                  ? sanitizeDecimalAnswerInput(e.target.value)
                  : e.target.value.replace(/[^\d]/g, ''),
              )
            }
            inputMode={allowDecimals ? 'decimal' : 'numeric'}
            placeholder="Enter answer"
            className={answerInputClass}
          />
        </>
      ) : (
        <Input
          value={sorobanAnswerText}
          readOnly
          placeholder=""
          aria-label="Your answer"
          className={answerInputClass}
        />
      )}

      <Button
        type="button"
        className="w-full rounded-full bg-amber-500 font-bold hover:bg-amber-600"
        onClick={onNext}
        disabled={busy || !canSubmit}
      >
        {isLast ? 'Submit' : 'Next'}
      </Button>
    </div>
  );
}
