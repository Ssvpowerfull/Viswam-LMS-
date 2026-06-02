import { Switch, View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { DsText } from './DsText';

type Props = {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
};

export function DsSwitch({ label, description, value, onValueChange }: Props) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        minHeight: theme.layout.minTouchTarget,
        gap: 16,
      }}
    >
      <View style={{ flex: 1 }}>
        <DsText variant="bodyMedium">{label}</DsText>
        {description ? (
          <DsText variant="caption" color="muted" style={{ marginTop: 4 }}>
            {description}
          </DsText>
        ) : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.colors.border, true: theme.colors.primary }}
        thumbColor={theme.colors.surface}
        accessibilityLabel={label}
      />
    </View>
  );
}
