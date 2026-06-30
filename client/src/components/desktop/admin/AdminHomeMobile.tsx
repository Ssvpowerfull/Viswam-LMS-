import { useEffect, useMemo, useState } from "react";
import { API_BASE_URL } from "@/lib/api-config";
import { fetchAdminProductWorkspace, type ProductWorkspace } from "@/lib/products";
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

type Stats = { students: number; teachers: number; classes: number };

type RawVideo = Omit<DashVideo, "onPress">;

type AdminHomeCache = {
  workspace: ProductWorkspace | null;
  stats: Stats;
  videos: RawVideo[];
};

const CACHE_KEY = "admin-home";

function adminWelcomeName(schoolName?: string, fullName?: string): string {
  const full = String(fullName || "").trim();
  if (full) return full.split(/\s+/)[0];
  const school = String(schoolName || "").trim();
  if (school.length > 1) return school;
  return "Admin";
}

export default function AdminHomeMobile({
  schoolName,
  fullName,
  onNavigate,
  onLogout,
}: {
  schoolName?: string;
  fullName?: string;
  onNavigate: (tab: string) => void;
  onLogout: () => void;
}) {
  const cached = readUiCache<AdminHomeCache>(CACHE_KEY);
  const [workspace, setWorkspace] = useState<ProductWorkspace | null>(cached?.workspace ?? null);
  const [stats, setStats] = useState<Stats>(
    cached?.stats ?? { students: 0, teachers: 0, classes: 0 },
  );
  const [rawVideos, setRawVideos] = useState<RawVideo[]>(cached?.videos ?? []);
  const [videosLoading, setVideosLoading] = useState(() => !cached?.videos?.length);
  const [loading, setLoading] = useState(() => !cached);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const token = localStorage.getItem("authToken");
      const headers = {
        Authorization: `Bearer ${token || ""}`,
        "Content-Type": "application/json",
      };
      const [w, statsRes] = await Promise.all([
        fetchAdminProductWorkspace(),
        fetch(`${API_BASE_URL}/api/admin/dashboard/stats`, { headers }).catch(() => null),
      ]);
      if (cancelled) return;
      setWorkspace(w);
      let nextStats: Stats = cached?.stats ?? { students: 0, teachers: 0, classes: 0 };
      if (statsRes?.ok) {
        const j = await statsRes.json().catch(() => ({}));
        const d = j.data || j;
        nextStats = {
          students: d.totalStudents ?? d.students ?? 0,
          teachers: d.totalTeachers ?? d.teachers ?? 0,
          classes: d.totalClasses ?? d.classes ?? 0,
        };
        setStats(nextStats);
      }
      setLoading(false);

      const recent = await fetchRecentPathVideosForRole("admin");
      if (cancelled) return;
      setRawVideos(recent);
      setVideosLoading(false);
      writeUiCache<AdminHomeCache>(CACHE_KEY, {
        workspace: w,
        stats: nextStats,
        videos: recent,
      });
    };
    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const videos = useMemo<DashVideo[]>(
    () => rawVideos.map((v) => ({ ...v, onPress: () => onNavigate("learning-paths") })),
    [rawVideos, onNavigate],
  );

  const assignedProducts = useMemo<AssignedProduct[]>(() => {
    const assignments = workspace?.admin?.productAssignments || [];
    const products = workspace?.products || [];
    return assignments.map((a) => {
      const prod = products.find(
        (p) => String(p.code).toUpperCase() === String(a.productCode).toUpperCase(),
      );
      return {
        productCode: a.productCode,
        productName: prod?.name || a.productCode,
        structureType: prod?.structureType,
      };
    });
  }, [workspace]);

  const openPaths = () => onNavigate("learning-paths");

  const { myPrograms, allPrograms } = useMemo(
    () => buildDashboardProgramTiles(assignedProducts, () => openPaths()),
    [assignedProducts],
  );

  const slides = useMemo(
    () => buildWelcomeBannerSlides(myPrograms, openPaths),
    [myPrograms],
  );

  const classCount = workspace?.classes?.length || stats.classes;
  const statsLine = `${assignedProducts.length} products · ${stats.students} students · ${stats.teachers} teachers · ${classCount} classes`;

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
      welcomeName={adminWelcomeName(schoolName, fullName)}
      roleCaption="School admin — students, teachers & learning library"
      slides={slides}
      myPrograms={myPrograms}
      allPrograms={allPrograms}
      recentVideos={videos}
      recentVideosLoading={videosLoading}
      statsLine={statsLine}
      onLogout={onLogout}
      onOpenBrowse={openPaths}
      logoSize="md"
    />
  );
}
