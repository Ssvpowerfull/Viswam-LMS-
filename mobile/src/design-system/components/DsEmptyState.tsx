import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsText } from './DsText';
import { DsButton } from './DsButton';

type Props = {
  icon?: keyof typeof Ionicons.glyphMap;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function DsEmptyState({ icon = 'folder-open-outline', title, description, actionLabel, onAction }: Props) {
  const { theme } = useTheme();
  const styles = useThemedStyles((t) => ({
    wrap: { alignItems: 'center' as const, paddingVertical: t.spacing['10'], paddingHorizontal: t.spacing['6'] },
    icon: {
      width: 64,
      height: 64,
      borderRadius: 20,
      backgroundColor: t.colors.primaryMuted,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      marginBottom: t.spacing['5'],
    },
  }));

  return (
    <View style={styles.wrap}>
      <View style={styles.icon}>
        <Ionicons name={icon} size={28} color={theme.colors.primary} />
      </View>
      <DsText variant="h3" style={{ textAlign: 'center' }}>
        {title}
      </DsText>
      {description ? (
        <DsText variant="body" color="muted" style={{ textAlign: 'center', marginTop: 8 }}>
          {description}
        </DsText>
      ) : null}
      {actionLabel && onAction ? (
        <View style={{ marginTop: 20, alignSelf: 'stretch' }}>
          <DsButton label={actionLabel} onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}
