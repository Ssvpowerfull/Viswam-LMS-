import { cn } from '@/lib/utils';
import type { AbacusQuestionItem } from '@/lib/abacus-api';
import { getAbacusQuestionLines, isAbacusExpressionQuestion } from '@/lib/abacus-practice-utils';

type Props = {
  question: AbacusQuestionItem;
  align?: 'left' | 'right';
  variant?: 'default' | 'compact' | 'landscape' | 'dense' | 'sheet';
};

/** Renders abacus questions — one line for %, BODMAS, √, etc.; stacked lines for column addition. */
export function AbacusQuestionText({ question, align = 'right', variant = 'default' }: Props) {
  const lines = getAbacusQuestionLines(question);
  const singleLine = isAbacusExpressionQuestion(question);
  const textAlign = align === 'left' ? 'text-left' : 'text-right';

  if (singleLine) {
    return (
      <div
        className={cn(
          'flex w-full items-center justify-center',
          variant === 'sheet' ? 'min-h-[36px]' : 'min-h-[22px]',
        )}
      >
        <p
          className={cn(
            'abacus-on-light-card-text w-full font-bold',
            variant === 'compact' && 'text-[13px] leading-[17px]',
            variant === 'dense' && 'text-[11px] leading-[14px]',
            variant === 'landscape' && 'text-lg leading-6',
            variant === 'sheet' && 'text-2xl leading-8 tracking-wide',
            variant === 'default' && 'text-sm leading-[18px]',
            textAlign,
          )}
        >
          {lines[0] ?? '?'}
        </p>
      </div>
    );
  }

  return (
    <div className={cn('flex w-full flex-col', align === 'right' && 'items-end', variant === 'sheet' ? 'gap-1' : 'gap-0.5')}>
      {lines.map((line, i) => (
        <p
          key={i}
          className={cn(
            'abacus-on-light-card-text font-bold',
            variant === 'landscape' && 'text-xl leading-[26px]',
            variant === 'compact' && 'text-sm leading-[18px]',
            variant === 'dense' && 'text-[11px] leading-[14px]',
            variant === 'sheet' && 'text-[28px] leading-9 tracking-wide',
            variant === 'default' && 'text-[17px] leading-[22px]',
            textAlign,
          )}
        >
          {line}
        </p>
      ))}
    </div>
  );
}
