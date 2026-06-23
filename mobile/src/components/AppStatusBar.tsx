import { StatusBar } from 'expo-status-bar';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

/** Sync status bar with user theme preference. */
export function AppStatusBar() {
  const { colors } = useAppAppearance();
  return <StatusBar style={colors.statusBar} />;
}
