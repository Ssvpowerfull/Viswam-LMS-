import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useColorScheme } from 'react-native';
import { createTheme } from './createTheme';
import { saveThemePreference } from './storage';
import type { DesignTheme, ThemePreference } from './types';

type ThemeContextValue = {
  theme: DesignTheme;
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  toggleMode: () => void;
  ready: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolveMode(preference: ThemePreference, system: 'light' | 'dark' | null | undefined): 'light' | 'dark' {
  if (preference === 'system') return system === 'dark' ? 'dark' : 'light';
  return preference;
}

/**
 * Dark is mandatory for student / teacher / admin / login.
 * Super Admin uses ForceLightMode to temporarily switch to light.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('dark');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void (async () => {
      // App default is dark. Super Admin ForceLightMode switches to light after ready.
      await saveThemePreference('dark');
      setPreferenceState('dark');
      setReady(true);
    })();
  }, []);

  const resolvedMode = resolveMode(preference, systemScheme === 'unspecified' ? null : systemScheme);
  const theme = useMemo(() => createTheme(resolvedMode), [resolvedMode]);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    void saveThemePreference(pref);
  }, []);

  const toggleMode = useCallback(() => {
    // Dark is mandatory outside Super Admin (ForceLightMode).
    setPreference('dark');
  }, [setPreference]);

  const value = useMemo(
    () => ({ theme, preference, setPreference, toggleMode, ready }),
    [theme, preference, setPreference, toggleMode, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}

export function useThemeColors() {
  return useTheme().theme.colors;
}
