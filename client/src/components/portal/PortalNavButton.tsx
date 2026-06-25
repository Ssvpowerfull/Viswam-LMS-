import { Calculator, GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';

type Portal = 'abacus' | 'viswam';

type Props = {
  portal: Portal;
  onClick: () => void;
  className?: string;
};

const CONFIG = {
  abacus: {
    label: 'Abacus',
    Icon: Calculator,
    gradient: 'from-amber-400 via-amber-500 to-orange-600',
    border: 'border-amber-300/80',
    text: 'text-amber-900',
  },
  viswam: {
    label: 'Viswam LMS',
    Icon: GraduationCap,
    gradient: 'from-emerald-400 via-emerald-500 to-teal-600',
    border: 'border-emerald-300/80',
    text: 'text-emerald-900',
  },
};

export function PortalNavButton({ portal, onClick, className }: Props) {
  const cfg = CONFIG[portal];
  const Icon = cfg.Icon;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Open ${cfg.label}`}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border bg-white px-3 py-1.5 pr-4 shadow-sm transition hover:shadow-md active:scale-[0.98]',
        cfg.border,
        className,
      )}
    >
      <span
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br text-white shadow-inner',
          cfg.gradient,
        )}
      >
        <Icon className="h-4 w-4" strokeWidth={2.25} />
      </span>
      <span className={cn('text-sm font-extrabold tracking-tight', cfg.text)}>{cfg.label}</span>
    </button>
  );
}
