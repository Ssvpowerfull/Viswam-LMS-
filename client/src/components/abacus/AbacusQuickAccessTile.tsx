import { Link } from 'wouter';
import { ChevronRight, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

type Props = {
  href: string;
  title: string;
  subtitle: string;
  icon?: LucideIcon;
  className?: string;
  /** Flat row for use inside a shared box (matches My results list style). */
  embedded?: boolean;
};

export function AbacusQuickAccessTile({
  href,
  title,
  subtitle,
  icon: Icon,
  className,
  embedded = false,
}: Props) {
  return (
    <Link
      href={href}
      className={cn(
        'group flex items-center gap-3 transition-colors',
        embedded
          ? 'bg-white px-4 py-3.5 hover:bg-slate-50/80 sm:px-5'
          : 'rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm hover:border-indigo-200 hover:bg-slate-50/80',
        className,
      )}
    >
      {Icon ? (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-800">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-slate-900">{title}</p>
        <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>
      </div>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-700 transition-transform group-hover:translate-x-0.5">
        <ChevronRight className="h-4 w-4" />
      </span>
    </Link>
  );
}
