import { Link } from 'wouter';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

type Props = {
  href: string;
  title: string;
  subtitle: string;
  className?: string;
};

export function AbacusQuickAccessTile({ href, title, subtitle, className }: Props) {
  return (
    <Link
      href={href}
      className={cn(
        'group flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm transition-colors hover:border-indigo-200 hover:bg-slate-50/80',
        className,
      )}
    >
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
