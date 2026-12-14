import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import type { TeacherOttVideo } from '@/lib/ott/quota-api';
import type { SchoolOttQuota } from '@/lib/ott/quota-api';
import { formatFileSize } from '@/lib/format-bytes';
import { TvShell } from '../components/TvShell';
import { TvFocusable } from '../components/TvFocusable';
import { TvOttCard } from '../components/TvOttCard';
import { TvStreamPlayer } from '../components/TvStreamPlayer';
import { TvOfflinePlayer } from '../components/TvOfflinePlayer';
import { useTvFocus } from '../hooks/useTvFocus';
import { getTvOfflinePlaybackUrl, hasTvOfflineVideo } from '../lib/tv-offline-store';
import {
  confirmTvOttStreamStart,
  downloadTvOttVideo,
  fetchTvOttCatalog,
  fetchTvOttQuota,
  requestTvOttStream,
  resolveTvOttMode,
  resolveTvOttRole,
  tvDownloadsEnabled,
  tvStreamingEnabled,
  type TvOttRole,
} from '../lib/tv-ott';

export default function TvOttBrowse() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const subjectFilter = params.get('subject');

  const [role, setRole] = useState<TvOttRole | null>(null);
  const [quota, setQuota] = useState<SchoolOttQuota | null>(null);
  const [videos, setVideos] = useState<TeacherOttVideo[]>([]);
  const [offlineIds, setOfflineIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  // catalog read failure only; `error` also carries download/offline messages, whose Retry must not reload (UI-04)
  const [loadError, setLoadError] = useState('');
  const [streamPlayer, setStreamPlayer] = useState<{
    title: string;
    url: string;
    hlsUrl?: string | null;
    contentId: string;
  } | null>(null);
  const [offlinePlayer, setOfflinePlayer] = useState<{ title: string; url: string } | null>(null);
  const [actionBusy, setActionBusy] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});

  const mode = resolveTvOttMode(quota);
  // No school policy loaded: offer neither instead of assuming hybrid (HUI-081).
  const showStream = quota ? tvStreamingEnabled(quota, mode) : false;
  const showDownload = quota ? tvDownloadsEnabled(quota, mode) : false;

  const { containerRef, focusFirst } = useTvFocus();

  const refreshOfflineFlags = useCallback(async (r: TvOttRole, list: TeacherOttVideo[]) => {
    const ids = new Set<string>();
    await Promise.all(
      list.map(async (v) => {
        if (await hasTvOfflineVideo(v._id, r)) ids.add(v._id);
      }),
    );
    setOfflineIds(ids);
  }, []);

  const load = useCallback(
    async (ottRole: TvOttRole) => {
      setLoading(true);
      setError('');
      setLoadError('');
      try {
        const [list, q] = await Promise.all([fetchTvOttCatalog(ottRole), fetchTvOttQuota(ottRole)]);
        setVideos(list);
        setQuota(q);
        await refreshOfflineFlags(ottRole, list);
      } catch {
        setLoadError('Could not load videos.');
      } finally {
        setLoading(false);
        setTimeout(focusFirst, 100);
      }
    },
    [focusFirst, refreshOfflineFlags],
  );

  useEffect(() => {
    const r = resolveTvOttRole();
    if (!r) {
      setLocation('/tv/login');
      return;
    }
    setRole(r);
    void load(r);
  }, [load, setLocation]);

  const filtered = useMemo(() => {
    if (!subjectFilter) return videos;
    return videos.filter((v) => (v.subjectName || 'General') === subjectFilter);
  }, [videos, subjectFilter]);

  const watchNow = async (video: TeacherOttVideo) => {
    if (!role) return;
    if (offlineIds.has(video._id)) {
      setError('Already downloaded — this video is saved on this TV. Use Play offline.');
      return;
    }
    setActionBusy(video._id);
    setError('');
    try {
      const res = await requestTvOttStream(role, video._id);
      if (!res.ok || !res.data?.playbackUrl) {
        setError(
          res.code === 'VIEW_LIMIT_REACHED' || /view limit reached/i.test(res.message || '')
            ? res.message || 'View limit reached. Contact your administrator for more access.'
            : res.message || 'Streaming not available for this video.',
        );
        return;
      }
      setStreamPlayer({
        title: video.title,
        url: res.data.playbackUrl,
        hlsUrl: res.data.hlsUrl,
        contentId: video._id,
      });
    } finally {
      setActionBusy(null);
    }
  };

  const playOffline = async (video: TeacherOttVideo) => {
    if (!role) return;
    setActionBusy(video._id);
    setError('');
    try {
      const playback = await getTvOfflinePlaybackUrl(video._id, role);
      if (!playback) {
        setError('Offline file not found on this TV. Download again.');
        return;
      }
      setOfflinePlayer({ title: playback.title, url: playback.url });
    } finally {
      setActionBusy(null);
    }
  };

  const saveToTv = async (video: TeacherOttVideo) => {
    if (!role) return;
    setActionBusy(video._id);
    setError('');
    setDownloadProgress((p) => ({ ...p, [video._id]: 0 }));
    try {
      await downloadTvOttVideo(role, video._id, video.title, (prog) => {
        setDownloadProgress((p) => ({ ...p, [video._id]: prog.percent }));
      });
      setOfflineIds((prev) => new Set(prev).add(video._id));
      const q = await fetchTvOttQuota(role);
      if (q) setQuota(q);
      else setError('Saved to this TV, but the school usage figure could not be refreshed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setActionBusy(null);
      setDownloadProgress((p) => {
        const next = { ...p };
        delete next[video._id];
        return next;
      });
    }
  };

  const onPlaybackStarted = async () => {
    if (!role || !streamPlayer) return;
    await confirmTvOttStreamStart(role, streamPlayer.contentId);
  };

  const title = subjectFilter || 'All videos';

  return (
    <TvShell
      title={title}
      onBack={() => setLocation('/tv/home')}
      headerRight={
        <>
          <TvFocusable className="px-4 py-2 bg-white/10 text-sm" onClick={() => setLocation('/tv/downloads')}>
            Downloads
          </TvFocusable>
          <TvFocusable className="px-4 py-2 bg-white/10 text-sm" onClick={() => setLocation('/tv/home')}>
            Home
          </TvFocusable>
        </>
      }
    >
      <div ref={containerRef}>
        {quota ? (
          <p className="text-white/60 text-sm mb-4">
            {showStream && showDownload
              ? 'Hybrid — Watch now or save to this TV'
              : showStream
                ? 'Streaming mode'
                : showDownload
                  ? 'Download mode — videos save on this TV'
                  : 'OTT delivery'}{' '}
            · School remaining {formatFileSize(quota.schoolBytesRemaining)}
          </p>
        ) : !loading && !loadError ? (
          <div role="alert" className="mb-4 flex items-center gap-4 text-red-300">
            <span>Could not load your school's video settings, so Watch and Save are off.</span>
            {role ? (
              <TvFocusable className="px-4 py-2 bg-white/10 text-sm text-white" onClick={() => void load(role)}>
                Retry
              </TvFocusable>
            ) : null}
          </div>
        ) : null}

        {loading ? <p className="text-white/70">Loading catalog…</p> : null}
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
        {error ? <p className="text-red-300 mb-4">{error}</p> : null}

        {!loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {filtered.map((video) => {
              const busy = actionBusy === video._id;
              const saved = offlineIds.has(video._id);
              const pct = downloadProgress[video._id];

              return (
                <div key={video._id} className="space-y-3">
                  <TvOttCard
                    video={video}
                    onSelect={() => (saved ? playOffline(video) : showStream ? watchNow(video) : saveToTv(video))}
                    subtitle={saved ? 'Saved on this TV' : video.subjectName}
                  />
                  <div className="flex flex-col gap-2">
                    {saved ? (
                      <TvFocusable
                        className="w-full py-3 bg-sky-500 text-white font-semibold text-sm disabled:opacity-50"
                        disabled={busy}
                        onClick={() => playOffline(video)}
                      >
                        Play offline
                      </TvFocusable>
                    ) : null}
                    {showStream && !saved ? (
                      <TvFocusable
                        className="w-full py-3 bg-emerald-500 text-[#0B1F3A] font-semibold text-sm disabled:opacity-50"
                        disabled={busy}
                        onClick={() => watchNow(video)}
                      >
                        {busy && !pct ? 'Starting…' : 'Watch now'}
                      </TvFocusable>
                    ) : null}
                    {showDownload && !saved ? (
                      <TvFocusable
                        className="w-full py-3 bg-amber-500 text-[#0B1F3A] font-semibold text-sm disabled:opacity-50"
                        disabled={busy}
                        onClick={() => saveToTv(video)}
                      >
                        {pct != null ? `Saving… ${pct}%` : busy ? 'Saving…' : 'Save to TV'}
                      </TvFocusable>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {!loading && !loadError && filtered.length === 0 ? <p className="text-white/60">No videos in this category.</p> : null}
      </div>

      {streamPlayer ? (
        <TvStreamPlayer
          title={streamPlayer.title}
          playbackUrl={streamPlayer.hlsUrl || streamPlayer.url}
          onClose={() => setStreamPlayer(null)}
          onPlaybackStarted={onPlaybackStarted}
        />
      ) : null}

      {offlinePlayer ? (
        <TvOfflinePlayer
          title={offlinePlayer.title}
          playbackUrl={offlinePlayer.url}
          onClose={() => setOfflinePlayer(null)}
        />
      ) : null}
    </TvShell>
  );
}
