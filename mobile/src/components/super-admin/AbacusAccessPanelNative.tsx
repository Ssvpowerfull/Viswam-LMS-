import { Switch, StyleSheet, Text, View } from 'react-native';
import { AbacusCategoryLevelFieldsNative } from '@/src/components/super-admin/AbacusCategoryLevelFieldsNative';
import type { AbacusCategory } from '@/src/lib/abacus/types';
import { colors, radius, spacing } from '@/src/theme';

type Props = {
  enabled: boolean;
  onEnabledChange: (on: boolean) => void;
  catalog: AbacusCategory[];
  category: string;
  level: string;
  onCategoryChange: (value: string) => void;
  onLevelChange: (value: string) => void;
  /** Shown under the switch label (e.g. teacher vs student). */
  hint?: string;
  levelLabel?: string;
};

export function AbacusAccessPanelNative({
  enabled,
  onEnabledChange,
  catalog,
  category,
  level,
  onCategoryChange,
  onLevelChange,
  hint =
    'Optional. When on, this person can sign in to the Abacus portal. Category and level set their ceiling; all prior levels in the flow unlock automatically.',
  levelLabel = 'Level (ceiling)',
}: Props) {
  return (
    <View style={styles.panel}>
      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text style={styles.switchLabel}>Abacus portal</Text>
          <Text style={styles.hint}>{hint}</Text>
        </View>
        <Switch
          value={enabled}
          onValueChange={(on) => {
            onEnabledChange(on);
            if (!on) {
              onCategoryChange('');
              onLevelChange('');
            }
          }}
          trackColor={{ false: colors.border, true: '#f59e0b' }}
          thumbColor={enabled ? '#fff' : '#f4f4f5'}
        />
      </View>
      {enabled ? (
        <AbacusCategoryLevelFieldsNative
          catalog={catalog}
          category={category}
          level={level}
          onCategoryChange={onCategoryChange}
          onLevelChange={onLevelChange}
          levelLabel={levelLabel}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#fcd34d',
    backgroundColor: '#fffbeb',
    gap: spacing.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  switchText: { flex: 1, minWidth: 0 },
  switchLabel: { fontSize: 14, fontWeight: '600', color: colors.text },
  hint: { fontSize: 12, color: colors.textMuted, marginTop: 4, lineHeight: 17 },
});
