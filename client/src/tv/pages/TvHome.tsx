import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation } from 'wouter';
import { clearAuthData } from '@/lib/auth-utils';
import { TvShell } from '../components/TvShell';
import { TvFocusable } from '../components/TvFocusable';
import { useTvFocus } from '../hooks/useTvFocus';
import { fetchTvOttCatalog, groupVideosBySubject, resolveTvOttRole } from '../lib/tv-ott';

export default function TvHome() {
  const [, setLocation] = useLocation();
  const [subjects, setSubjects] = useState<string[]>([]);
  const { containerRef, focusFirst } = useTvFocus();
  // Subject tiles come from the catalog; when it fails we say so instead of silently dropping them (HUI-063).
  const [catalogError, setCatalogError] = useState(false);

  const loadSubjects = useCallback(() => {
    const role = resolveTvOttRole();
    if (!role) {
      setLocation('/tv/login');
      return;
    }
    setCatalogError(false);
    void fetchTvOttCatalog(role)
      .then((videos) => {
        const groups = groupVideosBySubject(videos);
        setSubjects(groups.map((g) => g.name));
      })
      .catch(() => setCatalogError(true))
      .finally(() => setTimeout(focusFirst, 100));
  }, [focusFirst, setLocation]);

  useEffect(() => {
    loadSubjects();
  }, [loadSubjects]);

  const tiles = useMemo(
    () => [
      { id: 'all', label: 'All videos', href: '/tv/ott' },
      ...subjects.map((name) => ({
        id: name,
        label: name,
        href: `/tv/ott?subject=${encodeURIComponent(name)}`,
      })),
      { id: 'downloads', label: 'Downloads', href: '/tv/downloads' },
    ],
    [subjects],
  );

  const logout = () => {
    clearAuthData();
    setLocation('/tv/login');
  };

  return (
    <TvShell
      title="Viswam OTT"
      headerRight={
        <TvFocusable className="px-4 py-2 bg-white/10 text-sm" onClick={logout}>
          Log out
        </TvFocusable>
      }
    >
      <div ref={containerRef}>
        {catalogError ? (
          <div role="alert" className="mb-4 flex items-center gap-4 text-red-300">
            <span>Could not load your video subjects.</span>
            <TvFocusable className="px-4 py-2 bg-white/10 text-sm text-white" onClick={loadSubjects}>
              Retry
            </TvFocusable>
          </div>
        ) : null}
        <p className="text-white/70 text-lg mb-8">Choose a subject — use arrow keys and OK on your remote.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 max-w-6xl">
          {tiles.map((tile) => (
            <TvFocusable
              key={tile.id}
              className="tv-home-tile min-h-[140px] p-8 bg-white/5 text-left"
              onClick={() => setLocation(tile.href)}
            >
              <p className="text-2xl font-bold">{tile.label}</p>
              <p className="text-white/60 mt-2 text-sm">Browse lessons</p>
            </TvFocusable>
          ))}
        </div>
      </div>
    </TvShell>
  );
}
