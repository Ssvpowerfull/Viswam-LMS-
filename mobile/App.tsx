/**
 * Viswam OTT - global navigator defaults.
 * Expo Router applies these in `app/_layout.tsx` (entry: expo-router/entry).
 */
import { Colors } from './constants/Colors';

export const defaultScreenOptions = {
  headerShown: false,
  contentStyle: { backgroundColor: Colors.background },
} as const;

export const videoPlayerScreenOptions = {
  headerShown: true,
  headerStyle: { backgroundColor: Colors.primary },
  headerTintColor: Colors.primaryForeground,
  headerTitleStyle: {
    color: Colors.primaryForeground,
    fontWeight: '600' as const,
  },
} as const;

export default function App() {
  return null;
}
