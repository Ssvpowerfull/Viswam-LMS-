import { useMemo } from 'react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { AbacusCategory } from '@/lib/abacus-api';
import {
  formatAbacusCeilingLabel,
  formatAllowedAccessSummary,
  getGlobalRank,
} from '@/lib/abacus-access';

type Props = {
  catalog: AbacusCategory[];
  category: string;
  level: string;
  onCategoryChange: (value: string) => void;
  onLevelChange: (value: string) => void;
  fieldClass?: string;
  levelLabel?: string;
  /** When false, hide the cumulative unlock preview under the pickers. */
  showUnlockPreview?: boolean;
};

export function AbacusCategoryLevelFields({
  catalog,
  category,
  level,
  onCategoryChange,
  onLevelChange,
  fieldClass = '',
  levelLabel = 'Level (ceiling)',
  showUnlockPreview = true,
}: Props) {
  const levels = useMemo(() => {
    const cat = catalog.find((c) => c.name === category);
    return cat?.levels || [];
  }, [catalog, category]);

  const unlockSummary = useMemo(() => {
    if (!category || !level) return '';
    const rank = getGlobalRank(category, level);
    if (!rank) return '';
    return formatAllowedAccessSummary(rank);
  }, [category, level]);

  const ceilingLabel = formatAbacusCeilingLabel(category, level);
  const showPrior =
    showUnlockPreview && unlockSummary && unlockSummary !== ceilingLabel;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>
            Abacus category <span className="text-red-500">*</span>
          </Label>
          <Select
            value={category}
            onValueChange={(value) => {
              onCategoryChange(value);
              onLevelChange('');
            }}
          >
            <SelectTrigger className={fieldClass}>
              <SelectValue placeholder="Select category" />
            </SelectTrigger>
            <SelectContent>
              {catalog.map((c) => (
                <SelectItem key={c.name} value={c.name}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>
            Abacus {levelLabel.toLowerCase()} <span className="text-red-500">*</span>
          </Label>
          <Select value={level} onValueChange={onLevelChange} disabled={!category}>
            <SelectTrigger className={fieldClass}>
              <SelectValue
                placeholder={category ? `Select ${levelLabel.toLowerCase()}` : 'Pick category first'}
              />
            </SelectTrigger>
            <SelectContent>
              {levels.map((l) => (
                <SelectItem key={l} value={l}>
                  {l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {showPrior ? (
        <p className="text-xs leading-relaxed text-slate-600">
          Unlocks all prior levels in the Abacus flow:{' '}
          <span className="font-medium text-slate-800">{unlockSummary}</span>
        </p>
      ) : showUnlockPreview && category && level ? (
        <p className="text-xs text-slate-600">
          Practice access includes this level and all lower ranks in the flow.
        </p>
      ) : null}
    </div>
  );
}

export function isAbacusProductRef(
  productCode: string | undefined,
  catalogProducts: { code: string; name?: string }[] = [],
): boolean {
  const code = String(productCode || '').trim();
  if (!code) return false;
  if (/abacus/i.test(code)) return true;
  const product = catalogProducts.find(
    (p) => p.code === code || p.code.toUpperCase() === code.toUpperCase(),
  );
  return product ? /abacus/i.test(`${product.code} ${product.name || ''}`) : false;
}

export function schoolProductCodesIncludeAbacus(
  codes: Array<string | undefined> | undefined,
  catalogProducts: { code: string; name?: string }[] = [],
): boolean {
  return (codes || []).some((c) => isAbacusProductRef(c, catalogProducts));
}

export function productAssignmentRowsIncludeAbacus(
  rows: { productCode?: string }[],
  catalogProducts: { code: string; name?: string }[] = [],
): boolean {
  return rows.some((row) => isAbacusProductRef(row.productCode, catalogProducts));
}
