import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import { uniqueLevelChipItems } from '@/src/lib/abacus/access';
import type { AbacusPortalCatalogCategory } from '@/src/lib/abacus/types';
import { colors } from '@/src/theme';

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

  const categoryOptions = useMemo(
    () => catalog.map((c) => ({ value: c.category, label: c.category })),
    [catalog],
  );

  const levelOptions = useMemo(
    () => levelItems.map((item) => ({ value: item.id, label: item.label })),
    [levelItems],
  );

  useEffect(() => {
    if (!levelOptions.length) return;
    if (!level || !levelOptions.some((o) => o.value === level)) {
      onLevelChange(levelOptions[0].value);
    }
  }, [category, level, levelOptions, onLevelChange]);

  if (loading) {
    return <Text style={styles.hint}>Loading categories…</Text>;
  }

  if (!catalog.length) {
    return <Text style={styles.hint}>No categories available for your assigned level.</Text>;
  }

  const categoryValue = category || categoryOptions[0]?.value || '';
  const levelValue =
    level && levelOptions.some((o) => o.value === level)
      ? level
      : levelOptions[0]?.value || '';

  return (
    <View style={styles.wrap}>
      <OttFilterDropdown
        label="Category"
        value={categoryValue}
        options={categoryOptions}
        onChange={(value) => {
          onCategoryChange(value);
          const cat = catalog.find((c) => c.category === value);
          const first = uniqueLevelChipItems(cat?.levels)[0];
          onLevelChange(first?.id || '');
        }}
      />
      <OttFilterDropdown
        label="Level"
        value={levelValue}
        options={
          levelOptions.length
            ? levelOptions
            : [{ value: '', label: 'Select a category first' }]
        }
        onChange={onLevelChange}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  hint: { color: colors.textMuted, fontSize: 13, lineHeight: 18, textAlign: 'center' },
});
