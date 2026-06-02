import { useEffect } from 'react';
import { useTheme } from '@/src/design-system';

/** Super-admin mobile shell always uses light theme (brand colors). */
export function ForceLightMode({ children }: { children: React.ReactNode }) {
  const { setPreference, preference } = useTheme();

  useEffect(() => {
    if (preference !== 'light') {
      setPreference('light');
    }
  }, [preference, setPreference]);

  return <>{children}</>;
}
