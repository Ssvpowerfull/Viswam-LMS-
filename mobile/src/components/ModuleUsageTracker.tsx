import type { ReactNode } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import { noteModuleUsageActivity, useModuleUsageTracker } from '@/src/hooks/use-module-usage-tracker';

/**
 * Mounts native module-usage tracking next to the router.
 *
 * Renders a passthrough wrapper so touches (Abacus taps, scrolling, etc.)
 * count as activity the same way pointer events do on web.
 */
export function ModuleUsageTracker({ children }: { children: ReactNode }) {
  useModuleUsageTracker();

  const onTouch = (_event?: GestureResponderEvent) => {
    noteModuleUsageActivity();
  };

  return (
    <View style={styles.fill} onTouchStart={onTouch} onTouchMove={onTouch} collapsable={false}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
