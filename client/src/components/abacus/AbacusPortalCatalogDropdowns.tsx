import { useEffect, useMemo } from 'react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { uniqueLevelChipItems } from '@/lib/abacus-access';
import type { AbacusPortalCatalogCategory } from '@/lib/abacus-api';

type Props = {
  catalog: AbacusPortalCatalogCategory[];
  category: string;
  level: string;
  onCategoryChange: (value: string) => void;
  onLevelChange: (value: string) => void;
  loading?: boolean;
};

export function AbacusPortalCatalogDropdowns({
  catalog,
  category,
  level,
  onCategoryChange,
  onLevelChange,
  loading = false,
}: Props) {
  const levelItems = useMemo(() => {
    const cat = catalog.find((c) => c.category === category);
    return uniqueLevelChipItems(cat?.levels);
  }, [catalog, category]);

  const categoryValue = category || catalog[0]?.category || '';
  const levelValue =
    level && levelItems.some((o) => o.id === level) ? level : levelItems[0]?.id || '';

  useEffect(() => {
    if (!levelItems.length) return;
    if (!level || !levelItems.some((o) => o.id === level)) {
      onLevelChange(levelItems[0].id);
    }
  }, [category, level, levelItems, onLevelChange]);

  if (loading) {
    return <p className="text-center text-sm text-slate-500">Loading categories…</p>;
  }

  if (!catalog.length) {
    return (
      <p className="text-center text-sm text-slate-500">
        No categories available for your assigned level.
      </p>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="abacus-category">Category</Label>
        <Select
          value={categoryValue}
          onValueChange={(value) => {
            onCategoryChange(value);
            const cat = catalog.find((c) => c.category === value);
            const first = uniqueLevelChipItems(cat?.levels)[0];
            onLevelChange(first?.id || '');
          }}
        >
          <SelectTrigger id="abacus-category">
            <SelectValue placeholder="Select category" />
          </SelectTrigger>
          <SelectContent>
            {catalog.map((c) => (
              <SelectItem key={c.category} value={c.category}>
                {c.category}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="abacus-level">Level</Label>
        <Select value={levelValue} onValueChange={onLevelChange}>
          <SelectTrigger id="abacus-level">
            <SelectValue placeholder="Select level" />
          </SelectTrigger>
          <SelectContent>
            {levelItems.length ? (
              levelItems.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.label}
                </SelectItem>
              ))
            ) : (
              <SelectItem value="" disabled>
                Select a category first
              </SelectItem>
            )}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
