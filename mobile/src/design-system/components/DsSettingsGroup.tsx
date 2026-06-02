import { View } from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsCard } from './DsCard';
import { DsText } from './DsText';

type Props = {
  title: string;
  description?: string;
  children: React.ReactNode;
};

export function DsSettingsGroup({ title, description, children }: Props) {
  const styles = useThemedStyles((t) => ({
    wrap: { marginBottom: t.spacing['6'] },
    header: { marginBottom: t.spacing['3'], paddingHorizontal: 4 },
    inner: { gap: 0 },
    divider: { height: 1, backgroundColor: t.colors.border, marginVertical: 4 },
  }));

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <DsText variant="label" color="muted">
          {title}
        </DsText>
        {description ? (
          <DsText variant="caption" color="muted" style={{ marginTop: 4 }}>
            {description}
          </DsText>
        ) : null}
      </View>
      <DsCard padding>
        <View style={styles.inner}>{children}</View>
      </DsCard>
    </View>
  );
}
