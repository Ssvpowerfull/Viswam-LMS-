import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { formatFileSize } from '@/lib/format-bytes';
import { TvShell } from '../components/TvShell';
import { TvFocusable } from '../components/TvFocusable';
import { TvOfflinePlayer } from '../components/TvOfflinePlayer';
import { useTvFocus } from '../hooks/useTvFocus';
import {
  deleteTvOfflineVideo,
  getTvOfflinePlaybackUrl,
  getTvOfflineStorageStats,
  listTvOfflineVideos,
  type TvOfflineRecord,
} from '../lib/tv-offline-store';
import { resolveTvOttRole, type TvOttRole } from '../lib/tv-ott';

export default function TvDownloads() {
  const [, setLocation] = useLocation();
  const [role, setRole] = useState<TvOttRole | null>(null);
  const [items, setItems] = useState<TvOfflineRecord[]>([]);
  const [stats, setStats] = useState({ count: 0, bytes: 0 });
  const [loading, setLoading] = useState(true);
  const [player, setPlayer] = useState<{ title: string; url: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { containerRef, focusFirst } = useTvFocus();

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async (r: TvOttRole) => {
    setLoading(true);
    setLoadError('');
    try {
      const list = await listTvOfflineVideos(r);
      const s = await getTvOfflineStorageStats(r);
      setItems(list);
      setStats(s);
    } catch {
      // IndexedDB open/read failed: say so instead of hanging on "Loading…" or claiming no downloads.
      setItems([]);
      setLoadError("Could not read this TV's saved videos.");
    } finally {
      setLoading(false);
      setTimeout(focusFirst, 100);
    }
  }, [focusFirst]);

  useEffect(() => {
    const r = resolveTvOttRole();
    if (!r) {
      setLocation('/tv/login');
      return;
    }
    setRole(r);
    void load(r);
  }, [load, setLocation]);

  const playOffline = async (item: TvOfflineRecord) => {
    if (!role) return;
    setBusy(item.contentId);
    try {
      const playback = await getTvOfflinePlaybackUrl(item.contentId, role);
      if (!playback) return;
      setPlayer({ title: playback.title, url: playback.url });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (item: TvOfflineRecord) => {
    if (!role) return;
    setBusy(item.contentId);
    try {
      await deleteTvOfflineVideo(item.contentId);
      await load(role);
    } finally {
      setBusy(null);
    }
  };

  return (
    <TvShell
      title="Downloads on this TV"
      onBack={() => setLocation('/tv/home')}
      headerRight={
        <TvFocusable className="px-4 py-2 bg-white/10 text-sm" onClick={() => setLocation('/tv/home')}>
          Home
        </TvFocusable>
      }
    >
      <div ref={containerRef}>
        <p className="text-white/70 text-lg mb-6">
          {loadError ? '—' : `${stats.count} video${stats.count === 1 ? '' : 's'} saved on this TV · ${formatFileSize(stats.bytes)} used`}
        </p>

        {loadError ? (
          <div role="alert" className="mb-4 flex items-center gap-4 text-red-300">
            <span>{loadError}</span>
            {role ? (
              <TvFocusable className="px-4 py-2 bg-white/10 text-sm text-white" onClick={() => void load(role)}>
                Retry
              </TvFocusable>
            ) : null}
          </div>
        ) : null}

        {loading ? <p className="text-white/60">Loading…</p> : null}

        {!loading && !loadError && items.length === 0 ? (
          <div className="space-y-4">
            <p className="text-white/60 text-lg">No downloads on this TV yet.</p>
            <TvFocusable
              className="px-6 py-4 bg-emerald-500 text-[#0B1F3A] font-semibold inline-block"
              onClick={() => setLocation('/tv/ott')}
            >
              Browse videos
            </TvFocusable>
          </div>
        ) : null}

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {items.map((item) => (
            <div key={item.contentId} className="bg-white/5 rounded-xl p-6 space-y-4">
              <p className="font-semibold text-lg line-clamp-2">{item.title}</p>
              <p className="text-white/60 text-sm">{formatFileSize(item.bytes)}</p>
              <div className="flex flex-wrap gap-3">
                <TvFocusable
                  className="flex-1 min-w-[120px] py-3 bg-emerald-500 text-[#0B1F3A] font-semibold text-sm disabled:opacity-50"
                  disabled={busy === item.contentId}
                  onClick={() => playOffline(item)}
                >
                  Play offline
                </TvFocusable>
                <TvFocusable
                  className="px-4 py-3 bg-white/10 text-sm disabled:opacity-50"
                  disabled={busy === item.contentId}
                  onClick={() => remove(item)}
                >
                  Remove
                </TvFocusable>
              </div>
            </div>
          ))}
        </div>
      </div>

      {player ? (
        <TvOfflinePlayer title={player.title} playbackUrl={player.url} onClose={() => setPlayer(null)} />
      ) : null}
    </TvShell>
  );
}
