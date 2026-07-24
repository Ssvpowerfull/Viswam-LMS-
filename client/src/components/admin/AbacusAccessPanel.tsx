import { Switch } from '@/components/ui/switch';
import { AbacusCategoryLevelFields } from '@/components/admin/AbacusCategoryLevelFields';
import type { AbacusCategory } from '@/lib/abacus-api';

type Props = {
  enabled: boolean;
  onEnabledChange: (on: boolean) => void;
  catalog: AbacusCategory[];
  category: string;
  level: string;
  onCategoryChange: (value: string) => void;
  onLevelChange: (value: string) => void;
  fieldClass?: string;
  levelLabel?: string;
  hint?: string;
};

export function AbacusAccessPanel({
  enabled,
  onEnabledChange,
  catalog,
  category,
  level,
  onCategoryChange,
  onLevelChange,
  fieldClass,
  levelLabel = 'Level (ceiling)',
  hint =
    'Optional. When on, this person can sign in to the Abacus portal. Category and level set their ceiling; all prior levels in the flow unlock automatically.',
}: Props) {
  return (
    <div className="rounded-xl border border-amber-200/80 bg-amber-50/60 p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">Abacus portal</p>
          <p className="mt-1 text-xs text-slate-600">{hint}</p>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={(on) => {
            onEnabledChange(on);
            if (!on) {
              onCategoryChange('');
              onLevelChange('');
            }
          }}
          aria-label="Toggle Abacus portal access"
        />
      </div>
      {enabled ? (
        <div className="mt-4">
          <AbacusCategoryLevelFields
            catalog={catalog}
            category={category}
            level={level}
            onCategoryChange={onCategoryChange}
            onLevelChange={onLevelChange}
            fieldClass={fieldClass}
            levelLabel={levelLabel}
          />
        </div>
      ) : null}
    </div>
  );
}
