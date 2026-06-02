import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ThemePreference } from './types';

const KEY = 'viswam_theme_preference';

export async function loadThemePreference(): Promise<ThemePreference | null> {
  const raw = await AsyncStorage.getItem(KEY);
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  return null;
}

export async function saveThemePreference(pref: ThemePreference): Promise<void> {
  await AsyncStorage.setItem(KEY, pref);
}
