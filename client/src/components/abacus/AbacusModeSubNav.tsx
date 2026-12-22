import { Link } from 'wouter';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

type ModeNavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  href?: string;
};

type Props = {
  items: ModeNavItem[];
  activeId: string;
};

/** Practice mode tabs under the Abacus header. */
export function AbacusModeSubNav({ items, activeId }: Props) {
  return (
    <nav
      className="mb-4 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm"
      aria-label="Practice modes"
    >
      <div className="flex gap-2">
        {items.map((item) => {
          if (!item.href) return null;
          const Icon = item.icon;
          const isActive = activeId === item.id;
          return (
            <Link
              key={item.id}
              href={item.href}
              className={cn(
                'flex min-h-[4.75rem] flex-1 flex-col items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-center text-[10px] font-bold leading-snug sm:text-[11px]',
                isActive
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={2} />
              <span className="w-full">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
