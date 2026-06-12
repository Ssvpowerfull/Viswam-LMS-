import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  active?: boolean;
};

/** Large focus target for 10-foot TV UI (D-pad + OK). */
export function TvFocusable({ children, className, active, onFocus, onBlur, ...props }: Props) {
  const [focused, setFocused] = useState(false);

  return (
    <button
      type="button"
      data-tv-focusable="true"
      className={cn(
        'tv-focusable relative rounded-xl border-[3px] border-transparent outline-none transition-all duration-150',
        'focus-visible:border-[var(--tv-focus,#34d399)] focus-visible:ring-4 focus-visible:ring-[var(--tv-focus,#34d399)]/50',
        focused && 'tv-focusable--focused border-[var(--tv-focus,#34d399)] ring-4 ring-[var(--tv-focus,#34d399)]/50 scale-[1.04] shadow-[0_0_24px_rgba(52,211,153,0.45)]',
        active && !focused && 'border-[var(--tv-focus,#34d399)]/60 bg-white/10',
        className,
      )}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      {...props}
    >
      {children}
      {focused ? (
        <span
          className="pointer-events-none absolute top-2 right-2 h-2.5 w-2.5 rounded-full bg-[var(--tv-focus,#34d399)] shadow-[0_0_8px_rgba(52,211,153,0.9)]"
          aria-hidden
        />
      ) : null}
    </button>
  );
}
