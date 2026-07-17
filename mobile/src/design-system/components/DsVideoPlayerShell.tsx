import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsTopBar } from './DsTopBar';
import { DsText } from './DsText';
import { DsBadge } from './DsBadge';

type Props = {
  title: string;
  subtitle?: string;
  offline?: boolean;
  onBack: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
};

/** Chrome for LMS / OTT video pages - player slot + metadata. */
export function DsVideoPlayerShell({ title, subtitle, offline, onBack, children, footer }: Props) {
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles((t) => ({
    root: { flex: 1, backgroundColor: t.colors.background },
    player: {
      backgroundColor: '#000',
      minHeight: 220,
      justifyContent: 'center' as const,
    },
    meta: {
      padding: t.layout.screenPadding,
      paddingBottom: insets.bottom + 16,
      gap: 8,
    },
  }));

  return (
    <View style={styles.root}>
      <DsTopBar title={title} subtitle={subtitle} onBackPress={onBack} showThemeToggle={false} />
      <View style={styles.player}>{children}</View>
      <View style={styles.meta}>
        {offline ? <DsBadge tone="success">Offline · locked download</DsBadge> : null}
        <DsText variant="h2">{title}</DsText>
        {subtitle ? <DsText variant="body" color="muted">{subtitle}</DsText> : null}
        {footer}
      </View>
    </View>
  );
}
