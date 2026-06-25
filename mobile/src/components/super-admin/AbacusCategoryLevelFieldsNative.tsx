import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import type { AbacusCategory } from '@/src/lib/abacus/types';
import { colors } from '@/src/theme';

const PLACEHOLDER_CATEGORY = '__pick_category__';
const PLACEHOLDER_LEVEL = '__pick_level__';

type Props = {
  catalog: AbacusCategory[];
  category: string;
  level: string;
  onCategoryChange: (value: string) => void;
  onLevelChange: (value: string) => void;
};

export function AbacusCategoryLevelFieldsNative({
  catalog,
  category,
  level,
  onCategoryChange,
  onLevelChange,
}: Props) {
  const levels = useMemo(() => {
    const cat = catalog.find((c) => c.name === category);
    return cat?.levels || [];
  }, [catalog, category]);

  const categoryValue = category || PLACEHOLDER_CATEGORY;
  const levelValue = level || PLACEHOLDER_LEVEL;

  const categoryOptions = useMemo(
    () => [
      { value: PLACEHOLDER_CATEGORY, label: 'Select category' },
      ...catalog.map((c) => ({ value: c.name, label: c.name })),
    ],
    [catalog],
  );

  const levelOptions = useMemo(
    () => [
      { value: PLACEHOLDER_LEVEL, label: category ? 'Select level' : 'Pick category first' },
      ...levels.map((l) => ({ value: l, label: l })),
    ],
    [levels, category],
  );

  return (
    <View style={styles.wrap}>
      {catalog.length ? (
        <>
          <OttFilterDropdown
            label="Abacus category *"
            value={categoryValue}
            options={categoryOptions}
            onChange={(value) => {
              if (value === PLACEHOLDER_CATEGORY) {
                onCategoryChange('');
                onLevelChange('');
                return;
              }
              onCategoryChange(value);
              onLevelChange('');
            }}
          />
          <OttFilterDropdown
            label="Abacus level *"
            value={levelValue}
            options={levelOptions}
            onChange={(value) => {
              if (value === PLACEHOLDER_LEVEL) {
                onLevelChange('');
                return;
              }
              onLevelChange(value);
            }}
          />
        </>
      ) : (
        <Text style={styles.hint}>Loading Abacus categories… reopen the form if this stays empty.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4 },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
});
