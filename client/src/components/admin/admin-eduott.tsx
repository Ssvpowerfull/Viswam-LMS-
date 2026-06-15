import { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearch } from 'wouter';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Play,
  Search,
  Video as VideoIcon,
  Radio,
  Eye,
  Users,
  Calendar,
  Loader2,
  Download,
  Monitor,
  HardDrive,
  CheckCircle2,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatFileSize } from '@/lib/format-bytes';
import { API_BASE_URL } from '@/lib/api-config';
import { withCacheBust } from '@/lib/cache-bust';
import { resolveContentDurationSeconds } from '@/lib/eduott-video-utils';
import { AdminOttAnalyticsPanel } from '@/components/admin/AdminOttAnalyticsPanel';
import { mapAdminRowToOttVideo, type AdminOttSourceRow } from '@/lib/ott/admin-map';
import {
  classFilterValuesMatch,
  subjectNameMatchesFilter,
} from '@/lib/subject-names';
import type { OttVideo } from '@/lib/ott/types';
import { AdminOttFeaturedHero } from '@/components/admin/AdminOttFeaturedHero';
import { TeacherScopeFilters } from '@/components/teacher/TeacherScopeFilters';
import {
  teacherClassOptionsFromScope,
  teacherSubjectOptionsFromScope,
} from '@/lib/teacher-api';
import {
  buildSchoolAdminProductScope,
  fetchAdminProductWorkspace,
} from '@/lib/products';
import { OttContentRow } from '@/components/viswam-ott/OttContentRow';
import { OttEmptyState } from '@/components/viswam-ott/OttEmptyState';
import { Progress } from '@/components/ui/progress';
import { OttMonthlyQuotaCard } from '@/components/ott/OttMonthlyQuotaCard';
import { OttUsagePanel } from '@/components/ott/OttUsagePanel';
import { OttMobileDownloadBanner } from '@/components/ott/OttMobileDownloadBanner';
import { OttOfflinePlayerModal } from '@/components/ott/OttOfflinePlayerModal';
import { OttStreamPlayerModal } from '@/components/ott/OttStreamPlayerModal';
import {
  fetchAdminSchoolOttQuota,
  fetchAdminOttDownloads,
  fetchAdminDesktopAppInfo,
  requestAdminOttDownload,
  confirmAdminOttDownload,
  confirmAdminOttStreamStart,
  requestAdminOttStream,
  formatOttBytes,
  resolveOttDownloadHref,
  resolveOttMode,
  type DesktopAppInfo,
  type OttDownloadRecord,
  type OttStreamPayload,
  type SchoolOttQuota,
} from '@/lib/ott/quota-api';
import {
  downloadDesktopOfflineOtt,
  getDesktopOttPlaybackUrl,
  getDesktopOttStorageStats,
  isDesktopOttAvailable,
  listDesktopOfflineOtt,
  promptOttInAppOnly,
  refreshDesktopOfflineOtt,
  deleteDesktopOfflineOtt,
  subscribeDesktopOttProgress,
  type DesktopOfflineOttFile,
} from '@/lib/desktop-ott-offline';
import { useToast } from '@/hooks/use-toast';
import { PRODUCT_NAME } from '@/lib/brand';

const ADMIN_OTT_SCOPE = 'admin' as const;

interface LiveSession {
  _id: string;
  title: string;
  description?: string;
  streamer: { _id: string; fullName: string; email: string };
  status: 'scheduled' | 'live' | 'ended' | 'cancelled';
  hlsUrl?: string;
  scheduledTime?: string;
  scheduledStartTime?: string;
  subject?: { _id: string; name: string };
  classNumber?: string;
  viewerCount: number;
}

function mapOttRowToVideo(content: Record<string, unknown>): AdminOttSourceRow | null {
  const rawFileUrl = String(content.fileUrl || '');
  if (
    rawFileUrl.includes('youtube.com') ||
    rawFileUrl.includes('youtu.be') ||
    content.contentChannel !== 'ott'
  ) {
    return null;
  }

  const subjectName = (content.subject as { name?: string })?.name || 'Unknown Subject';
  const subjectId =
    (content.subject as { _id?: string })?._id || (content.subject as string) || '';
  const classNum =
    content.classNumber != null && String(content.classNumber).trim() !== ''
      ? String(content.classNumber).trim()
      : (content.subject as { classNumber?: string })?.classNumber != null
        ? String((content.subject as { classNumber?: string }).classNumber).trim()
        : undefined;

  const durationInSeconds = resolveContentDurationSeconds({
    duration: content.duration as number,
    durationSeconds: content.durationSeconds as number,
  });

  let videoFileUrl = rawFileUrl;
  if (videoFileUrl && !videoFileUrl.startsWith('http') && !videoFileUrl.startsWith('//')) {
    videoFileUrl = videoFileUrl.startsWith('/')
      ? `${API_BASE_URL}${videoFileUrl}`
      : `${API_BASE_URL}/${videoFileUrl}`;
  }

  return {
    _id: String(content._id || ''),
    title: String(content.title || 'Untitled Video'),
    description: String(content.description || ''),
    durationSeconds: durationInSeconds,
    videoUrl: videoFileUrl,
    fileUrl: videoFileUrl,
    thumbnailUrl: String(content.thumbnailUrl || ''),
    views: Number(content.views) || 0,
    createdAt: String(content.createdAt || content.date || new Date().toISOString()),
    subjectId: String(subjectId),
    subjectName,
    classNumber: classNum,
    productCode: String(
      content.productCode || (content.subject as { productCode?: string })?.productCode || '',
    )
      .trim()
      .toUpperCase(),
    size: Number(content.size ?? content.fileSizeBytes) || 0,
  };
}

export default function AdminEduOTT() {
  const search = useSearch();
  const { toast } = useToast();
  const isDesktopApp = isDesktopOttAvailable();
  const [mode, setMode] = useState<'videos' | 'live'>('videos');
  const [videoSubview, setVideoSubview] = useState<'browse' | 'library'>('browse');
  const [schoolQuota, setSchoolQuota] = useState<SchoolOttQuota | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [rawVideos, setRawVideos] = useState<AdminOttSourceRow[]>([]);
  const [liveSessions, setLiveSessions] = useState<LiveSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingSessions, setLoadingSessions] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [videoProductFilter, setVideoProductFilter] = useState('all');
  const [videoClassFilter, setVideoClassFilter] = useState('all');
  const [videoSubjectFilter, setVideoSubjectFilter] = useState('all');
  const [adminProductScope, setAdminProductScope] = useState(
    () => null as ReturnType<typeof buildSchoolAdminProductScope>,
  );
  const [sessionSearchTerm, setSessionSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [downloads, setDownloads] = useState<OttDownloadRecord[]>([]);
  const [localFiles, setLocalFiles] = useState<DesktopOfflineOttFile[]>([]);
  const [desktopInstaller, setDesktopInstaller] = useState<DesktopAppInfo | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [player, setPlayer] = useState<{ title: string; url: string } | null>(null);
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [streamBusyId, setStreamBusyId] = useState<string | null>(null);
  const [appStorage, setAppStorage] = useState({ count: 0, bytes: 0 });
  const ottVideos = useMemo(() => rawVideos.map(mapAdminRowToOttVideo), [rawVideos]);

  const ottMode = resolveOttMode(schoolQuota);
  const showDownload = ottMode === 'download' || ottMode === 'hybrid';
  const showStream =
    (ottMode === 'stream' || ottMode === 'hybrid') && schoolQuota?.streamingEnabled !== false;

  const downloadedIds = useMemo(
    () => new Set(downloads.map((d) => String(d.contentId))),
    [downloads],
  );

  const localIds = useMemo(
    () => new Set(localFiles.map((f) => String(f.contentId))),
    [localFiles],
  );

  const videoSizeById = useMemo(() => {
    const map = new Map<string, number>();
    rawVideos.forEach((row) => map.set(row._id, Number(row.size) || 0));
    return map;
  }, [rawVideos]);

  useEffect(() => {
    void fetchAdminProductWorkspace().then((workspace) => {
      setAdminProductScope(buildSchoolAdminProductScope(workspace));
    });
  }, []);

  useEffect(() => {
    setVideoSubjectFilter('all');
  }, [videoClassFilter]);

  useEffect(() => {
    setVideoClassFilter('all');
    setVideoSubjectFilter('all');
  }, [videoProductFilter]);

  const refreshAppStorage = useCallback(async () => {
    if (!isDesktopApp) return;
    const [local, stats] = await Promise.all([
      refreshDesktopOfflineOtt(ADMIN_OTT_SCOPE),
      getDesktopOttStorageStats(ADMIN_OTT_SCOPE),
    ]);
    setLocalFiles(local);
    setAppStorage(stats);
  }, [isDesktopApp]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setQuotaLoading(true);
      const [q, saved, desktop, local] = await Promise.all([
        fetchAdminSchoolOttQuota(),
        fetchAdminOttDownloads(),
        isDesktopApp ? Promise.resolve(null) : fetchAdminDesktopAppInfo(),
        isDesktopApp ? listDesktopOfflineOtt(ADMIN_OTT_SCOPE) : Promise.resolve([]),
      ]);
      if (!cancelled) {
        setSchoolQuota(q);
        setDownloads(saved);
        setDesktopInstaller(desktop);
        setLocalFiles(local);
        if (isDesktopApp) {
          const stats = await getDesktopOttStorageStats(ADMIN_OTT_SCOPE);
          setAppStorage(stats);
        }
        setQuotaLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isDesktopApp]);

  useEffect(() => {
    if (!isDesktopApp) return;
    return subscribeDesktopOttProgress(({ contentId, percent }) => {
      setDownloadProgress((prev) => ({ ...prev, [contentId]: percent }));
    });
  }, [isDesktopApp]);

  useEffect(() => {
    if (videoSubview === 'library' && isDesktopApp) {
      void refreshAppStorage();
    }
  }, [videoSubview, isDesktopApp, refreshAppStorage]);

  const removeLocal = useCallback(
    async (videoId: string, title: string) => {
      if (!isDesktopApp) return;
      const ok = window.confirm(`Remove "${title}" from this device? You can download it again later.`);
      if (!ok) return;
      await deleteDesktopOfflineOtt(videoId, ADMIN_OTT_SCOPE);
      await refreshAppStorage();
      toast({ title: 'Removed from library', description: 'Video deleted from this app.' });
    },
    [isDesktopApp, refreshAppStorage, toast],
  );

  const playLocal = useCallback(
    async (videoId: string, title: string) => {
      if (!isDesktopApp) {
        promptOttInAppOnly(toast);
        return;
      }
      const url = await getDesktopOttPlaybackUrl(videoId, ADMIN_OTT_SCOPE);
      if (!url) {
        toast({
          title: 'File not found in app',
          description: 'Tap Save & watch to store the video inside this app.',
          variant: 'destructive',
        });
        return;
      }
      setPlayer({ title, url });
    },
    [isDesktopApp, toast],
  );

  const saveVideoToApp = useCallback(
    async (videoId: string, title?: string, autoPlay = true) => {
      setDownloadingId(videoId);
      try {
        const req = await requestAdminOttDownload(videoId);
        if (!req.ok || !req.data?.downloadUrl) {
          toast({
            title: 'Cannot save video',
            description: req.message || 'Download URL unavailable',
            variant: 'destructive',
          });
          return false;
        }

        const bytes = req.data.bytes || videoSizeById.get(videoId) || 0;
        const href = resolveOttDownloadHref(req.data.downloadUrl);
        setDownloadProgress((prev) => ({ ...prev, [videoId]: 0 }));
        await downloadDesktopOfflineOtt(
          videoId,
          href,
          title || req.data.title || 'Video',
          ADMIN_OTT_SCOPE,
        );

        if (!req.data.alreadyDownloaded) {
          const confirm = await confirmAdminOttDownload(videoId, bytes);
          if (confirm.quota) setSchoolQuota(confirm.quota);
        }

        await refreshAppStorage();
        const [saved, q] = await Promise.all([fetchAdminOttDownloads(), fetchAdminSchoolOttQuota()]);
        setDownloads(saved);
        setSchoolQuota(q);
        setVideoSubview('library');

        if (autoPlay) {
          await playLocal(videoId, title || req.data.title || 'Video');
        }
        toast({
          title: 'Saved in app',
          description: `${formatFileSize(bytes)} stored on this device for offline viewing.`,
        });
        return true;
      } catch (err) {
        toast({
          title: 'Save failed',
          description: err instanceof Error ? err.message : 'Try again on Wi‑Fi',
          variant: 'destructive',
        });
        return false;
      } finally {
        setDownloadingId(null);
        setDownloadProgress((prev) => {
          const next = { ...prev };
          delete next[videoId];
          return next;
        });
      }
    },
    [playLocal, refreshAppStorage, toast, videoSizeById],
  );

  const blockWebPlayback = useCallback(() => {
    if (showStream) return;
    promptOttInAppOnly(toast);
  }, [showStream, toast]);

  const startStream = useCallback(
    async (videoId: string, title?: string) => {
      if (!showStream) return;
      setStreamBusyId(videoId);
      try {
        const res = await requestAdminOttStream(videoId);
        if (!res.ok || !res.data?.playbackUrl) {
          toast({
            title: res.code === 'VIEW_LIMIT_REACHED' ? 'View limit reached' : 'Cannot play video',
            description: res.message || 'Streaming is unavailable. Contact super admin.',
            variant: 'destructive',
          });
          return;
        }
        setStreaming({
          ...res.data,
          title: res.data.title || title || 'Video',
        });
      } catch (err) {
        toast({
          title: 'Stream failed',
          description: err instanceof Error ? err.message : 'Try again on Wi‑Fi',
          variant: 'destructive',
        });
      } finally {
        setStreamBusyId(null);
      }
    },
    [showStream, toast],
  );

  const handleVideoDownload = useCallback(
    async (videoId: string, title?: string) => {
      if (schoolQuota?.downloadsEnabled === false) {
        toast({
          title: 'Downloads disabled',
          description: 'Contact super admin to enable OTT downloads for your school.',
          variant: 'destructive',
        });
        return;
      }
      if (
        schoolQuota &&
        schoolQuota.canDownloadMore === false &&
        !downloadedIds.has(videoId)
      ) {
        toast({
          title: 'Quota exceeded',
          description: `Your monthly limit of ${schoolQuota.schoolMonthlyDownloadGB} GB is used.`,
          variant: 'destructive',
        });
        return;
      }

      if (isDesktopApp) {
        if (localIds.has(videoId)) {
          await playLocal(videoId, title || 'Video');
          return;
        }
        await saveVideoToApp(videoId, title, true);
        return;
      }

      promptOttInAppOnly(toast);
    },
    [downloadedIds, isDesktopApp, localIds, playLocal, saveVideoToApp, schoolQuota, toast],
  );

  const handlePrimaryVideoAction = useCallback(
    async (videoId: string, title?: string) => {
      if (showStream && !showDownload) {
        await startStream(videoId, title);
        return;
      }
      if (isDesktopApp && localIds.has(videoId)) {
        await playLocal(videoId, title || 'Video');
        return;
      }
      if (showDownload) {
        await handleVideoDownload(videoId, title);
        return;
      }
      if (showStream) {
        await startStream(videoId, title);
      }
    },
    [handleVideoDownload, isDesktopApp, localIds, playLocal, showDownload, showStream, startStream],
  );

  const loadOttVideos = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('authToken');
      if (!token) return;
      const response = await fetch(
        `${API_BASE_URL}${withCacheBust('/api/admin/curriculum/channel-content?channel=ott')}`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          cache: 'no-store',
        },
      );
      if (response.ok) {
        const data = await response.json();
        const list = data.data || data || [];
        const rows = (Array.isArray(list) ? list : [])
          .map((c: Record<string, unknown>) => mapOttRowToVideo(c))
          .filter((v): v is AdminOttSourceRow => !!v);
        setRawVideos(rows);
      }
    } catch (e) {
      console.error('Failed to fetch OTT videos:', e);
      setRawVideos([]);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshSchoolOttState = useCallback(async () => {
    const [q, saved] = await Promise.all([fetchAdminSchoolOttQuota(), fetchAdminOttDownloads()]);
    setSchoolQuota(q);
    setDownloads(saved);
  }, []);

  useEffect(() => {
    void loadOttVideos();
  }, [loadOttVideos]);

  useEffect(() => {
    const onFocus = () => {
      void loadOttVideos();
      void refreshSchoolOttState();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [loadOttVideos, refreshSchoolOttState]);

  const openVideoById = useCallback(
    (videoId: string) => {
      const found = ottVideos.find((v) => v.id === videoId);
      void handlePrimaryVideoAction(videoId, found?.title);
    },
    [ottVideos, handlePrimaryVideoAction],
  );

  useEffect(() => {
    if (loading || !ottVideos.length) return;
    const q = search.startsWith('?') ? search.slice(1) : search;
    const watchId = new URLSearchParams(q).get('watch');
    if (watchId) openVideoById(watchId);
  }, [search, loading, ottVideos, openVideoById]);

  useEffect(() => {
    if (mode !== 'live') return;
    let cancelled = false;
    (async () => {
      try {
        setLoadingSessions(true);
        const token = localStorage.getItem('authToken');
        if (!token) return;
        const response = await fetch(`${API_BASE_URL}/api/admin/streams`, {
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        });
        if (!cancelled && response.ok) {
          const data = await response.json();
          setLiveSessions(data.data || data || []);
        }
      } catch (e) {
        console.error('Failed to fetch live sessions:', e);
        if (!cancelled) setLiveSessions([]);
      } finally {
        if (!cancelled) setLoadingSessions(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const productByVideoId = useMemo(() => {
    const map = new Map<string, string>();
    rawVideos.forEach((v) => {
      if (v.productCode) map.set(String(v._id), String(v.productCode).toUpperCase());
    });
    return map;
  }, [rawVideos]);

  const videoProductOptions = useMemo(() => {
    const set = new Set<string>();
    rawVideos.forEach((v) => {
      if (v.productCode) set.add(String(v.productCode).toUpperCase());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rawVideos]);

  const videoClassOptions = useMemo(() => {
    const fromScope = teacherClassOptionsFromScope(adminProductScope, videoProductFilter);
    if (fromScope.length) return fromScope;
    const set = new Set<string>();
    ottVideos.forEach((v) => {
      if (v.classLabel) set.add(v.classLabel);
    });
    return Array.from(set).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
  }, [adminProductScope, ottVideos, videoProductFilter]);

  const videoSubjectOptions = useMemo(() => {
    const fromScope = teacherSubjectOptionsFromScope(
      adminProductScope,
      videoProductFilter,
      videoClassFilter,
    );
    if (fromScope.length) return fromScope;
    const names = new Set<string>();
    ottVideos.forEach((v) => {
      if (videoClassFilter !== 'all' && !classFilterValuesMatch(v.classLabel, videoClassFilter)) {
        return;
      }
      if (v.subjectName) names.add(v.subjectName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [adminProductScope, ottVideos, videoClassFilter, videoProductFilter]);

  const filteredVideos = useMemo(() => {
    return ottVideos.filter((video) => {
      const matchesSearch =
        video.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (video.description || '').toLowerCase().includes(searchTerm.toLowerCase());
      const matchesProduct =
        videoProductFilter === 'all' ||
        productByVideoId.get(String(video.id)) === videoProductFilter;
      const matchesClass =
        videoClassFilter === 'all' || classFilterValuesMatch(video.classLabel, videoClassFilter);
      const matchesSubject =
        videoSubjectFilter === 'all' ||
        subjectNameMatchesFilter(video.subjectName, videoSubjectFilter);
      return matchesSearch && matchesProduct && matchesClass && matchesSubject;
    });
  }, [
    ottVideos,
    searchTerm,
    videoProductFilter,
    productByVideoId,
    videoClassFilter,
    videoSubjectFilter,
  ]);

  const featured = filteredVideos[0] || null;

  const subjectRows = useMemo(() => {
    const map = new Map<string, OttVideo[]>();
    for (const v of filteredVideos) {
      const key = v.subjectName || 'Other';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(v);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredVideos]);

  const filteredSessions = useMemo(() => {
    return liveSessions.filter((session) => {
      const matchesSearch =
        session.title.toLowerCase().includes(sessionSearchTerm.toLowerCase()) ||
        (session.description || '').toLowerCase().includes(sessionSearchTerm.toLowerCase());
      const matchesStatus = filterStatus === 'all' || session.status === filterStatus;
      return matchesSearch && matchesStatus;
    });
  }, [liveSessions, sessionSearchTerm, filterStatus]);

  const desktopHref = desktopInstaller?.downloadUrl
    ? resolveOttDownloadHref(desktopInstaller.downloadUrl)
    : '';

  const filteredLibrary = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    if (!term) return localFiles;
    return localFiles.filter((row) => row.title?.toLowerCase().includes(term));
  }, [localFiles, searchTerm]);

  const downloadBlocked =
    schoolQuota?.downloadsEnabled === false || schoolQuota?.canDownloadMore === false;

  return (
    <div className="viswam-ott viswam-ott-admin">
      <header className="ott-admin-topbar">
        <div className="ott-admin-topbar-brand">
          <span className="ott-admin-topbar-logo">Viswam OTT</span>
          <span className="ott-admin-topbar-tag">
            {showStream && showDownload
              ? 'Stream online or save offline'
              : showStream
                ? 'Online streaming catalog'
                : 'In-app catalog & offline library'}
          </span>
        </div>
        <div className="ott-admin-mode-tabs">
          <button
            type="button"
            className={mode === 'videos' ? 'active' : ''}
            onClick={() => setMode('videos')}
          >
            <VideoIcon className="h-4 w-4" />
            On demand
          </button>
          <button
            type="button"
            className={mode === 'live' ? 'active' : ''}
            onClick={() => setMode('live')}
          >
            <Radio className="h-4 w-4" />
            Live
          </button>
        </div>
      </header>

      <div className="ott-admin-main px-4 sm:px-6 max-w-5xl mx-auto w-full space-y-4 pb-2">
        <OttMonthlyQuotaCard quota={schoolQuota} loading={quotaLoading} variant="admin" />
        <OttUsagePanel audience="admin" showSchoolUsers />

        {isDesktopApp ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <HardDrive className="h-5 w-5 text-emerald-700" />
              <div>
                <p className="font-semibold text-emerald-900">App storage (this device)</p>
                <p className="text-sm text-emerald-800">
                  {appStorage.count} video{appStorage.count === 1 ? '' : 's'} ·{' '}
                  {formatOttBytes(appStorage.bytes)} saved · unlimited replays
                </p>
              </div>
            </div>
            <Badge className="bg-emerald-600 text-white">{appStorage.count} in library</Badge>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100">
                  <Monitor className="h-5 w-5 text-slate-700" />
                </div>
                <div>
                  <h3 className="font-semibold text-slate-900">{PRODUCT_NAME} Desktop (.exe)</h3>
                  <p className="text-xs text-slate-600 mt-1 max-w-lg">
                    {desktopInstaller?.description ||
                      'Install the Windows desktop app to save and play OTT videos inside the app.'}
                  </p>
                </div>
              </div>
              {desktopInstaller?.available && desktopHref ? (
                <Button asChild className="bg-[#1A3557] hover:bg-[#152a45]">
                  <a href={desktopHref} download={desktopInstaller.fileName}>
                    <Download className="h-4 w-4 mr-2" />
                    Download desktop app
                  </a>
                </Button>
              ) : (
                <Badge variant="outline" className="text-amber-800 border-amber-300 bg-amber-50">
                  Desktop installer not hosted yet
                </Badge>
              )}
            </div>
          </div>
        )}

        {isDesktopApp ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant={videoSubview === 'browse' ? 'default' : 'outline'}
              className={videoSubview === 'browse' ? 'bg-[#1A3557]' : ''}
              onClick={() => setVideoSubview('browse')}
            >
              Browse
            </Button>
            <Button
              type="button"
              variant={videoSubview === 'library' ? 'default' : 'outline'}
              className={videoSubview === 'library' ? 'bg-emerald-600 hover:bg-emerald-700' : ''}
              onClick={() => setVideoSubview('library')}
            >
              <HardDrive className="h-4 w-4 mr-2" />
              My Library ({appStorage.count || localFiles.length})
            </Button>
          </div>
        ) : null}

        {downloads.length > 0 ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4">
            <div className="flex items-center gap-2 mb-2">
              <HardDrive className="h-4 w-4 text-emerald-700" />
              <h3 className="font-semibold text-emerald-900">Your downloaded videos</h3>
              <Badge variant="secondary">{downloads.length}</Badge>
            </div>
            <p className="text-xs text-emerald-800 mb-3">
              Total you downloaded this month:{' '}
              <strong>{formatOttBytes(schoolQuota?.adminBytesUsed || 0)}</strong>
            </p>
            <ul className="space-y-2 max-h-40 overflow-y-auto">
              {downloads.map((d) => (
                <li
                  key={d._id}
                  className="flex items-center justify-between gap-2 text-sm rounded-lg bg-white/80 px-3 py-2 border border-emerald-100"
                >
                  <span className="truncate font-medium text-slate-800">{d.title || 'Video'}</span>
                  <span className="shrink-0 text-xs text-slate-500">{formatOttBytes(d.bytes)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <OttMobileDownloadBanner mode={ottMode} streamingEnabled={schoolQuota?.streamingEnabled} />
      </div>

      {mode === 'videos' ? (
        <>
          {loading ? (
            <div className="flex min-h-[40vh] items-center justify-center">
              <Loader2 className="h-10 w-10 animate-spin text-emerald-500" />
            </div>
          ) : isDesktopApp && videoSubview === 'library' ? (
            <div className="ott-admin-main px-4 sm:px-6 max-w-5xl mx-auto w-full pb-8">
              {filteredLibrary.length === 0 ? (
                <OttEmptyState
                  message="No videos saved in this app yet. Go to Browse and tap Save & watch."
                  hasFilters={!!searchTerm}
                  onClearFilters={() => setSearchTerm('')}
                />
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredLibrary.map((item) => {
                    const id = String(item.contentId);
                    return (
                      <div
                        key={id}
                        className="group relative overflow-hidden rounded-xl bg-gradient-to-br from-slate-900 to-slate-800 text-white shadow-lg aspect-video flex flex-col justify-end p-4"
                      >
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(16,185,129,0.25),transparent_50%)]" />
                        <div className="relative z-10 text-left">
                          <p className="font-semibold line-clamp-2">{item.title || 'Video'}</p>
                          <p className="text-xs text-white/70 mt-1">{formatOttBytes(item.bytes)}</p>
                          <div className="flex gap-2 mt-3">
                            <Button
                              type="button"
                              size="sm"
                              className="bg-emerald-600 hover:bg-emerald-700"
                              onClick={() => void playLocal(id, item.title || 'Video')}
                            >
                              <Play className="h-3 w-3 mr-1 fill-current" /> Play
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              onClick={() => void removeLocal(id, item.title || 'Video')}
                            >
                              <Trash2 className="h-3 w-3 mr-1" /> Delete
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="ott-admin-main">
              <div className="ott-admin-feature-strip">
                <AdminOttFeaturedHero
                  featured={featured}
                  videoCount={filteredVideos.length}
                  onPlay={() => {
                    if (featured) void handlePrimaryVideoAction(featured.id, featured.title);
                    else blockWebPlayback();
                  }}
                />
                <AdminOttAnalyticsPanel variant="light" compact />
              </div>

              <div className="ott-filters-wrap">
                {adminProductScope?.products?.length ? (
                  <TeacherScopeFilters
                    productScope={adminProductScope}
                    selectedProduct={videoProductFilter}
                    selectedClass={videoClassFilter}
                    selectedSubject={videoSubjectFilter}
                    classOptions={videoClassOptions}
                    subjectOptions={videoSubjectOptions}
                    onProductChange={setVideoProductFilter}
                    onClassChange={setVideoClassFilter}
                    onSubjectChange={setVideoSubjectFilter}
                    compact
                  />
                ) : null}
                <div className="ott-filter-panel space-y-3">
                  <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-end">
                    <div className="flex-1 min-w-[200px] relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                      <Input
                        placeholder="Search titles, subjects…"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className="pl-10 bg-white border-emerald-200/80 text-slate-800 placeholder:text-slate-400"
                      />
                    </div>
                    {!adminProductScope?.products?.length && videoProductOptions.length > 1 ? (
                      <Select value={videoProductFilter} onValueChange={setVideoProductFilter}>
                        <SelectTrigger className="w-full md:w-[180px] bg-white border-emerald-200/80 text-slate-800">
                          <SelectValue placeholder="All products" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">All products</SelectItem>
                          {videoProductOptions.map((code) => (
                            <SelectItem key={code} value={code}>
                              {code}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : null}
                    {!adminProductScope?.products?.length ? (
                      <>
                        <Select value={videoClassFilter} onValueChange={setVideoClassFilter}>
                          <SelectTrigger className="w-full md:w-[180px] bg-white border-emerald-200/80 text-slate-800">
                            <SelectValue placeholder="All classes" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All classes</SelectItem>
                            {videoClassOptions.map((c) => (
                              <SelectItem key={c} value={c}>
                                Class {c}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Select value={videoSubjectFilter} onValueChange={setVideoSubjectFilter}>
                          <SelectTrigger className="w-full md:w-[200px] bg-white border-emerald-200/80 text-slate-800">
                            <SelectValue placeholder="All subjects" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">All subjects</SelectItem>
                            {videoSubjectOptions.map((name) => (
                              <SelectItem key={name} value={name}>
                                {name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </>
                    ) : null}
                  </div>
                </div>
              </div>

              {filteredVideos.length === 0 ? (
                <OttEmptyState
                  message={
                    searchTerm || videoClassFilter !== 'all' || videoSubjectFilter !== 'all'
                      ? 'No videos match your filters.'
                      : 'Upload videos in Super Admin → Content Studio → Viswam OTT.'
                  }
                  hasFilters={
                    !!(searchTerm || videoClassFilter !== 'all' || videoSubjectFilter !== 'all')
                  }
                  onClearFilters={() => {
                    setSearchTerm('');
                    setVideoClassFilter('all');
                    setVideoSubjectFilter('all');
                  }}
                />
              ) : (
                <div className="ott-admin-catalog space-y-6">
                  {filteredVideos.length > 1 ? (
                    <OttContentRow
                      title="Continue browsing"
                      subtitle={`${filteredVideos.length} lessons available`}
                      videos={filteredVideos}
                      onSelect={(v) => void handlePrimaryVideoAction(v.id, v.title)}
                    />
                  ) : null}
                  {subjectRows.map(([subjectName, rows]) => (
                    <div key={subjectName} className="space-y-3">
                      <OttContentRow
                        title={subjectName}
                        subtitle={`Class ${rows[0]?.classLabel || '—'} · ${rows.length} lesson${rows.length !== 1 ? 's' : ''}`}
                        videos={rows}
                        onSelect={(v) => void handlePrimaryVideoAction(v.id, v.title)}
                      />
                      <div className="flex flex-wrap gap-2 px-1">
                        {rows.map((v) => {
                          const onDevice = localIds.has(v.id);
                          const onServer = downloadedIds.has(v.id);
                          const busy = downloadingId === v.id;
                          const streamBusy = streamBusyId === v.id;
                          const progress = downloadProgress[v.id];
                          const blocked =
                            downloadBlocked && !onServer;
                          return (
                            <div key={v.id} className="flex flex-col gap-1 min-w-[140px]">
                              {busy && typeof progress === 'number' ? (
                                <Progress value={progress} className="h-1.5" />
                              ) : null}
                              <div className="flex flex-col gap-1">
                                {showStream ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    className="bg-sky-600 hover:bg-sky-700"
                                    disabled={streamBusy || busy}
                                    onClick={() => void startStream(v.id, v.title)}
                                  >
                                    {streamBusy ? (
                                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                                    ) : (
                                      <Play className="h-4 w-4 mr-1.5 fill-current" />
                                    )}
                                    Watch now
                                  </Button>
                                ) : null}
                                {showDownload ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant={onDevice ? 'outline' : 'default'}
                                    className={onDevice ? '' : 'bg-emerald-600 hover:bg-emerald-700'}
                                    disabled={busy || blocked || streamBusy}
                                    onClick={() => void handleVideoDownload(v.id, v.title)}
                                  >
                                    {busy ? (
                                      <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />
                                    ) : onDevice ? (
                                      <Play className="h-4 w-4 mr-1.5 fill-current" />
                                    ) : (
                                      <Download className="h-4 w-4 mr-1.5" />
                                    )}
                                    {blocked
                                      ? 'Quota full'
                                      : onDevice
                                        ? 'Play offline'
                                        : onServer
                                          ? 'Save & watch'
                                          : 'Save & watch'}
                                  </Button>
                                ) : null}
                              </div>
                              {onDevice ? (
                                <span className="text-[10px] text-emerald-700 flex items-center gap-1 px-1">
                                  <CheckCircle2 className="h-3 w-3" /> In app
                                </span>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="ott-admin-main ott-admin-main--live">
          <div className="ott-filter-panel">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
              <div className="flex-1 relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                <Input
                  placeholder="Search live sessions…"
                  value={sessionSearchTerm}
                  onChange={(e) => setSessionSearchTerm(e.target.value)}
                  className="pl-10 bg-white border-emerald-200/80 text-slate-800 placeholder:text-slate-400"
                />
              </div>
              <Select value={filterStatus} onValueChange={setFilterStatus}>
                <SelectTrigger className="w-full sm:w-[180px] bg-white border-emerald-200/80 text-slate-800">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All status</SelectItem>
                  <SelectItem value="scheduled">Scheduled</SelectItem>
                  <SelectItem value="live">Live</SelectItem>
                  <SelectItem value="ended">Ended</SelectItem>
                  <SelectItem value="cancelled">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {loadingSessions ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
            </div>
          ) : filteredSessions.length === 0 ? (
            <OttEmptyState message="No live sessions match your search." hasFilters={!!sessionSearchTerm} />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {filteredSessions.map((session) => (
                <article
                  key={session._id}
                  className="ott-live-card rounded-xl border border-emerald-200/80 bg-white p-5 transition hover:border-emerald-400 hover:shadow-md"
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h3 className="font-semibold text-emerald-950">{session.title}</h3>
                    <span className={`ott-live-badge ott-live-badge--${session.status}`}>
                      {session.status}
                    </span>
                  </div>
                  {session.description ? (
                    <p className="text-sm text-slate-400 mb-3 line-clamp-2">{session.description}</p>
                  ) : null}
                  <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" />
                      {session.streamer?.fullName || 'Host'}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" />
                      {session.viewerCount || 0} viewers
                    </span>
                    {(session.scheduledTime || session.scheduledStartTime) && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {new Date(
                          session.scheduledTime || session.scheduledStartTime || '',
                        ).toLocaleString()}
                      </span>
                    )}
                  </div>
                  {session.status === 'live' ? (
                    <button
                      type="button"
                      className="ott-btn-play mt-4 w-full justify-center"
                      onClick={() => blockWebPlayback()}
                    >
                      <Play className="h-4 w-4" />
                      Watch in mobile app
                    </button>
                  ) : null}
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      <OttOfflinePlayerModal
        open={Boolean(player)}
        title={player?.title || ''}
        playbackUrl={player?.url || null}
        onClose={() => setPlayer(null)}
      />
      <OttStreamPlayerModal
        open={Boolean(streaming)}
        title={streaming?.title || ''}
        playbackUrl={streaming?.playbackUrl || null}
        onClose={() => setStreaming(null)}
        onPlaybackStarted={() => {
          if (streaming?.contentId) {
            void confirmAdminOttStreamStart(streaming.contentId);
          }
        }}
      />
    </div>
  );
}
