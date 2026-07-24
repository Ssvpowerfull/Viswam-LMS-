import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { OttFilterDropdown } from '@/src/components/ott/OttFilterDropdown';
import type { AbacusCategory } from '@/src/lib/abacus/types';
import {
  formatAbacusCeilingLabel,
  formatAllowedAccessSummary,
  getGlobalRank,
} from '@/src/lib/abacus/access';
import { colors } from '@/src/theme';

const PLACEHOLDER_CATEGORY = '__pick_category__';
const PLACEHOLDER_LEVEL = '__pick_level__';

type Props = {
  catalog: AbacusCategory[];
  category: string;
  level: string;
  onCategoryChange: (value: string) => void;
  onLevelChange: (value: string) => void;
  levelLabel?: string;
  showUnlockPreview?: boolean;
};

export function AbacusCategoryLevelFieldsNative({
  catalog,
  category,
  level,
  onCategoryChange,
  onLevelChange,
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
    showUnlockPreview && Boolean(unlockSummary) && unlockSummary !== ceilingLabel;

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
      {
        value: PLACEHOLDER_LEVEL,
        label: category ? `Select ${levelLabel.toLowerCase()}` : 'Pick category first',
      },
      ...levels.map((l) => ({ value: l, label: l })),
    ],
    [levels, category, levelLabel],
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
            label={`Abacus ${levelLabel.toLowerCase()} *`}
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
          {showPrior ? (
            <Text style={styles.unlock}>
              Unlocks all prior levels in the Abacus flow:{' '}
              <Text style={styles.unlockStrong}>{unlockSummary}</Text>
            </Text>
          ) : showUnlockPreview && category && level ? (
            <Text style={styles.unlock}>
              Practice access includes this level and all lower ranks in the flow.
            </Text>
          ) : null}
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
  unlock: { fontSize: 12, color: colors.textMuted, lineHeight: 17, marginTop: 4 },
  unlockStrong: { fontWeight: '600', color: colors.text },
});
