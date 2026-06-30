import { useEffect, useMemo, useState } from "react";
import { fetchTeacherDashboard, type TeacherProductScope } from "@/lib/teacher-api";
import { fetchRecentPathVideosForRole } from "@/lib/desktop/recent-path-videos";
import {
  buildDashboardProgramTiles,
  buildWelcomeBannerSlides,
  type AssignedProduct,
} from "@/lib/desktop/dashboard-tiles";
import {
  StreamingDashboardShell,
  type DashVideo,
} from "@/components/desktop/StreamingDashboardShell";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { getUser } from "@/lib/auth-utils";
import { hasAbacusAccess, switchToAbacusPortal, shouldShowAbacusPortalEntry } from "@/lib/product-access";
import { useLocation } from "wouter";

type RawVideo = Omit<DashVideo, "onPress">;

type TeacherHomeCache = {
  stats: Record<string, number>;
  scope: TeacherProductScope | null;
  videos: RawVideo[];
};

const CACHE_KEY = "teacher-home";

function teacherDisplayName(fullName?: string, email?: string): string {
  if (fullName?.trim()) return fullName.trim().split(/\s+/)[0];
  const local = (email || "Teacher").split("@")[0] || "Teacher";
  const part = local.split(/[._-]/)[0] || "Teacher";
  return part.charAt(0).toUpperCase() + part.slice(1);
}

export default function TeacherHomeMobile({
  email,
  fullName,
  onNavigate,
  onLogout,
}: {
  email?: string;
  fullName?: string;
  onNavigate: (tab: string) => void;
  onLogout: () => void;
}) {
  const [, setLocation] = useLocation();
  const navUser = getUser();
  const cached = readUiCache<TeacherHomeCache>(CACHE_KEY);
  const [scope, setScope] = useState<TeacherProductScope | null>(cached?.scope ?? null);
  const [stats, setStats] = useState<Record<string, number>>(cached?.stats ?? {});
  const [rawVideos, setRawVideos] = useState<RawVideo[]>(cached?.videos ?? []);
  const [videosLoading, setVideosLoading] = useState(() => !cached?.videos?.length);
  const [loading, setLoading] = useState(() => !cached);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const data = await fetchTeacherDashboard().catch(() => null);
      if (cancelled) return;
      const nextStats = data?.stats || {};
      const nextScope = data?.productScope || null;
      setStats(nextStats);
      setScope(nextScope);
      setLoading(false);

      const recent = await fetchRecentPathVideosForRole("teacher");
      if (cancelled) return;
      setRawVideos(recent);
      setVideosLoading(false);
      writeUiCache<TeacherHomeCache>(CACHE_KEY, {
        stats: nextStats,
        scope: nextScope,
        videos: recent,
      });
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const videos = useMemo<DashVideo[]>(
    () => rawVideos.map((v) => ({ ...v, onPress: () => onNavigate("content") })),
    [rawVideos, onNavigate],
  );

  const assignedProducts = useMemo<AssignedProduct[]>(
    () =>
      (scope?.products || []).map((p) => ({
        productCode: p.productCode,
        productName: p.productName,
        structureType: p.structureType,
      })),
    [scope],
  );

  const openContent = () => onNavigate("content");

  const { myPrograms, allPrograms } = useMemo(
    () => buildDashboardProgramTiles(assignedProducts, () => openContent()),
    [assignedProducts],
  );

  const slides = useMemo(() => buildWelcomeBannerSlides(myPrograms, openContent), [myPrograms]);

  const productCount = assignedProducts.length;
  const studentCount = stats.totalStudents ?? 0;
  const classCount = stats.totalClasses ?? 0;
  const avg = stats.averagePerformance ?? 0;
  const statsLine = `${productCount} products · ${studentCount} students · ${classCount} classes · ${avg}% avg`;

  if (loading) {
    return (
      <div className="flex justify-center py-24">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2"
          style={{ borderColor: "var(--m-border)", borderTopColor: "var(--m-accent)" }}
        />
      </div>
    );
  }

  return (
    <StreamingDashboardShell
      logoSize="md"
      welcomeName={teacherDisplayName(fullName, email)}
      roleCaption={`${email || "Teacher"} — classes, content & offline learning`}
      slides={slides}
      myPrograms={myPrograms}
      allPrograms={allPrograms}
      recentVideos={videos}
      recentVideosLoading={videosLoading}
      statsLine={statsLine}
      onLogout={onLogout}
      onOpenBrowse={openContent}
      onOpenAbacus={
        shouldShowAbacusPortalEntry(navUser)
          ? () => setLocation(switchToAbacusPortal(navUser?.role))
          : undefined
      }
    />
  );
}
