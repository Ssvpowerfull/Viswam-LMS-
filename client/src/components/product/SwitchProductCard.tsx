import { Calculator } from 'lucide-react';
import { useLocation } from 'wouter';
import { getUser } from '@/lib/auth-utils';
import { switchToAbacusPortal, hasAbacusAccess } from '@/lib/product-access';

type Props = {
  className?: string;
};

/** Opens Abacus directly when the school has it enabled. */
export function SwitchProductCard({ className }: Props) {
  const [, setLocation] = useLocation();
  const user = getUser();

  if (!hasAbacusAccess(user)) return null;

  const goToAbacus = () => {
    setLocation(switchToAbacusPortal(user?.role));
  };

  return (
    <button
      type="button"
      onClick={goToAbacus}
      className={
        className ??
        'mb-4 flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition-colors hover:border-amber-400 hover:bg-amber-50/40'
      }
      style={{ background: 'var(--m-surface)', borderColor: 'var(--m-border)' }}
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-600 text-white shadow-sm">
        <Calculator className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-bold" style={{ color: 'var(--m-text)' }}>
          Abacus portal
        </div>
        <div className="text-xs" style={{ color: 'var(--m-text-muted)' }}>
          Open practice, assessments, and your abacus dashboard
        </div>
      </div>
    </button>
  );
}
