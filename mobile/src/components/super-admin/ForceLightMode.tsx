import { useEffect } from 'react';
import { useTheme } from '@/src/design-system';

/** Super-admin mobile shell always uses light theme (brand colors). */
export function ForceLightMode({ children }: { children: React.ReactNode }) {
  const { setPreference } = useTheme();

  useEffect(() => {
    setPreference('light');
    return () => {
      // Restore mandatory dark when leaving Super Admin.
      setPreference('dark');
    };
  }, [setPreference]);

  return <>{children}</>;
}
