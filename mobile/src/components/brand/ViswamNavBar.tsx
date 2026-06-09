import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '@/constants/Colors';
import { Layout } from '@/constants/Styles';
import { ViswamLogo } from '@/src/components/brand/ViswamLogo';

type Props = {
  children?: ReactNode;
  variant?: 'light' | 'dark';
  style?: StyleProp<ViewStyle>;
  /** Extra top safe-area padding (default on). */
  safeTop?: boolean;
};

/** Slim top bar with Viswam Edu Tech branding — use on dashboards and marketing screens. */
export function ViswamNavBar({ children, variant = 'dark', style, safeTop = true }: Props) {
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.bar,
        safeTop ? { paddingTop: insets.top + 8 } : null,
        style,
      ]}
    >
      <ViswamLogo size="sm" variant={variant} />
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: Layout.screenPadding,
    paddingBottom: 12,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
});
