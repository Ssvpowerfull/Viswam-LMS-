import { useEffect } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAbacusLegacyScripts, useAbacusStylesheet } from '@/hooks/use-abacus-legacy-scripts';

type Props = {
  resetKey: number;
  onValueChange: (value: number) => void;
  showBack?: boolean;
  onBack?: () => void;
};

/** Legacy DOM soroban from /abacus/js/abacus.js — used for digital practice on web. */
export function LegacySorobanPanel({ resetKey, onValueChange, showBack, onBack }: Props) {
  useAbacusStylesheet();

  const { loaded, error } = useAbacusLegacyScripts({
    scripts: ['/abacus/js/abacus.js'],
    requiredSelectors: ['#abacus', '#rodValuesRow', '#totalValue'],
  });

  useEffect(() => {
    if (!loaded) return;
    window.clearAbacus?.();
  }, [resetKey, loaded]);

  useEffect(() => {
    if (!loaded) return;
    const id = window.setInterval(() => {
      const v = window.getAbacusValue?.() ?? 0;
      onValueChange(v);
    }, 120);
    return () => window.clearInterval(id);
  }, [loaded, onValueChange]);

  return (
    <div className="abacus-practice-soroban-panel relative flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-slate-200 bg-[#eef6f3]">
      {showBack && onBack ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="absolute left-2 top-2 z-10 gap-1 rounded-full bg-white/95"
          onClick={onBack}
        >
          <ChevronLeft className="h-4 w-4" />
          Back
        </Button>
      ) : null}

      {!loaded && !error ? (
        <p className="m-auto text-sm text-slate-500">Loading soroban…</p>
      ) : null}
      {error ? <p className="m-auto text-sm text-red-600">{error}</p> : null}

      <div className="flex flex-1 flex-col items-center justify-center overflow-hidden p-2">
        <div className="abacus-wrapper w-full max-w-full">
          <div className="abacus-board-wrap mx-auto w-full max-w-full">
            <div className="abacus" id="abacus" />
          </div>
          <div className="below-board mt-2 w-full">
            <div className="rod-values-row" id="rodValuesRow" />
            <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
              <div className="abacus-value-box text-sm font-semibold text-[#0b1f3a]">
                Value: <span id="totalValue">0</span>
              </div>
              <Button type="button" variant="secondary" size="sm" onClick={() => window.clearAbacus?.()}>
                Clear
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
