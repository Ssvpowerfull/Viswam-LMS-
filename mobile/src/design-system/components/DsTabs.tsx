import { ScrollView, View } from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsPressable } from './DsPressable';
import { DsText } from './DsText';

export type DsTab = { id: string; label: string };

type Props = {
  tabs: DsTab[];
  active: string;
  onChange: (id: string) => void;
};

export function DsTabs({ tabs, active, onChange }: Props) {
  const styles = useThemedStyles((t) => ({
    row: { flexDirection: 'row' as const, gap: 8, paddingVertical: 4 },
    tab: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: t.radius.pill,
      borderWidth: 1,
      borderColor: t.colors.border,
      backgroundColor: t.colors.surface,
      minHeight: t.layout.minTouchTarget,
      justifyContent: 'center' as const,
    },
    tabActive: {
      backgroundColor: t.colors.primary,
      borderColor: t.colors.primary,
    },
  }));

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={styles.row}>
        {tabs.map((tab) => {
          const isActive = tab.id === active;
          return (
            <DsPressable
              key={tab.id}
              accessibilityLabel={tab.label}
              onPress={() => onChange(tab.id)}
              style={[styles.tab, isActive && styles.tabActive]}
            >
              <DsText variant="bodyMedium" color={isActive ? 'inverse' : 'secondary'} style={{ fontWeight: '600' }}>
                {tab.label}
              </DsText>
            </DsPressable>
          );
        })}
      </View>
    </ScrollView>
  );
}
