import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  applyTeacherQuestionKey,
  formatTeacherQuestionDisplay,
  TEACHER_QUESTION_ENTER_KEY,
  TEACHER_QUESTION_KEYPAD_ROWS,
} from '@/lib/abacus-teacher-question-input';

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Hidden textarea id for legacy Teacherabacus.js */
  legacyTextareaId?: string;
  className?: string;
  keypadOpen?: boolean;
  onKeypadOpenChange?: (open: boolean) => void;
};

export function AbacusTeacherQuestionField({
  value,
  onChange,
  placeholder = 'e.g. (12.5 + 3) × 2',
  legacyTextareaId = 'question_box',
  className,
  keypadOpen,
  onKeypadOpenChange,
}: Props) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = keypadOpen ?? internalOpen;

  const setOpen = (next: boolean) => {
    onKeypadOpenChange?.(next);
    if (keypadOpen === undefined) setInternalOpen(next);
  };
  const hiddenRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (hiddenRef.current) hiddenRef.current.value = value;
  }, [value]);

  const onKey = (key: string) => {
    if (key === TEACHER_QUESTION_ENTER_KEY) {
      setOpen(false);
      return;
    }
    onChange(applyTeacherQuestionKey(value, key));
  };

  return (
    <div className={cn('att-question-field', className)}>
      <div
        className={cn('att-question-display', open && 'att-question-display--focused')}
        role="textbox"
        tabIndex={0}
        aria-label="Math question input"
        onFocus={() => setOpen(true)}
      >
        {value ? (
          <span className="att-question-display-value">{formatTeacherQuestionDisplay(value)}</span>
        ) : (
          <span className="att-question-display-placeholder">{placeholder}</span>
        )}
      </div>

      <textarea
        id={legacyTextareaId}
        ref={hiddenRef}
        className="sr-only"
        aria-hidden
        tabIndex={-1}
        readOnly
        value={value}
      />

      {open ? (
        <div
          className="att-question-keypad-overlay"
          role="dialog"
          aria-label="Calculator keyboard"
          onClick={() => setOpen(false)}
        >
          <div
            className="att-question-keypad"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.preventDefault()}
            role="group"
          >
            <div className="att-question-keypad-header">
              <button
                type="button"
                className="att-question-keypad-close"
                onClick={() => setOpen(false)}
                aria-label="Close keyboard"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
            {TEACHER_QUESTION_KEYPAD_ROWS.map((row, rowIndex) => (
              <div
                key={`row-${rowIndex}`}
                className={cn(
                  'att-question-keypad-row',
                  row.length === 1 && row[0] === TEACHER_QUESTION_ENTER_KEY && 'att-question-keypad-row--enter',
                )}
              >
                {row.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={cn(
                      'att-question-key',
                      (key === '⌫' || key === 'C') && 'att-question-key--action',
                      (key === '+' ||
                        key === '-' ||
                        key === '×' ||
                        key === '÷' ||
                        key === '(' ||
                        key === ')') &&
                        'att-question-key--op',
                      key === TEACHER_QUESTION_ENTER_KEY && 'att-question-key--enter',
                    )}
                    onClick={() => onKey(key)}
                    aria-label={key === '⌫' ? 'Backspace' : key === 'C' ? 'Clear' : key}
                  >
                    {key}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
