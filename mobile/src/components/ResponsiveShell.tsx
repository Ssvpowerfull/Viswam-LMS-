import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';

type Props = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** When true, caps content width on tablets / TVs and centers it. */
  centered?: boolean;
  /** Outer horizontal padding (default on). Turn off when the child manages its own gutters. */
  pad?: boolean;
};

/** Wraps screens so tablets / TVs use wider layout instead of stretched phone UI. */
export function ResponsiveShell({ children, style, centered = true, pad = true }: Props) {
  const { contentMaxWidth, screenPadding, isWideLayout } = useDeviceFormFactor();

  return (
    <View style={[styles.root, style]}>
      <View
        style={[
          styles.inner,
          pad ? { paddingHorizontal: screenPadding } : null,
          centered && isWideLayout && contentMaxWidth
            ? { maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' }
            : null,
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, width: '100%' },
  inner: { flex: 1, width: '100%' },
});
