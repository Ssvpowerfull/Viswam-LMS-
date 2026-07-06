import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { API_BASE_URL } from "@/lib/api-config";
import {
  fetchAdminProductWorkspace,
  getCachedAdminProductWorkspace,
  ADMIN_HOME_UI_CACHE_KEY,
  buildSchoolAdminProductScope,
  normalizeProductCode,
  productPosterCacheKey,
  type ProductWorkspace,
} from "@/lib/products";
import {
  buildDashboardProgramTiles,
  buildWelcomeBannerSlides,
  type AssignedProduct,
  CENTURY_SKILLS_SUBTITLE,
} from "@/lib/desktop/dashboard-tiles";
import { StreamingDashboardShell } from "@/components/desktop/StreamingDashboardShell";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";

type Stats = { students: number; teachers: number; classes: number };

type AdminHomeCache = {
  workspace: ProductWorkspace | null;
  stats: Stats;
};

const CACHE_KEY = ADMIN_HOME_UI_CACHE_KEY;

function adminWelcomeName(schoolName?: string, fullName?: string): string {
  const full = String(fullName || "").trim();
  if (full) return full.split(/\s+/)[0];
  const school = String(schoolName || "").trim();
  if (school.length > 1) return school;
  return "Admin";
}

function readAdminHomeCache(): AdminHomeCache | null {
  return readUiCache<AdminHomeCache>(CACHE_KEY);
}

export default function AdminHomeMobile({
  schoolName,
  fullName,
  onNavigate,
  onLogout,
  embedded = false,
}: {
  schoolName?: string;
  fullName?: string;
  onNavigate: (tab: string) => void;
  onLogout: () => void;
  /** Inside PremiumDashboardShell — hide duplicate logo / logout row */
  embedded?: boolean;
}) {
  const [, setLocation] = useLocation();
  const cached = readAdminHomeCache();
  const [workspace, setWorkspace] = useState<ProductWorkspace | null>(
    cached?.workspace ?? getCachedAdminProductWorkspace() ?? null,
  );
  const [stats, setStats] = useState<Stats>(
    cached?.stats ?? { students: 0, teachers: 0, classes: 0 },
  );
  const [refreshing, setRefreshing] = useState(() => !workspace);
  const [showCatalog, setShowCatalog] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const loadStats = async () => {
      const token = localStorage.getItem("authToken");
      const headers = {
        Authorization: `Bearer ${token || ""}`,
        "Content-Type": "application/json",
      };
      const statsRes = await fetch(`${API_BASE_URL}/api/admin/dashboard/stats`, { headers }).catch(
        () => null,
      );
      if (cancelled || !statsRes?.ok) return null;
      const j = await statsRes.json().catch(() => ({}));
      const d = j.data || j;
      return {
        students: d.totalStudents ?? d.students ?? 0,
        teachers: d.totalTeachers ?? d.teachers ?? 0,
        classes: d.totalClasses ?? d.classes ?? 0,
      } satisfies Stats;
    };

    const load = async () => {
      const programsWorkspace = await fetchAdminProductWorkspace(undefined, { lite: true });
      if (cancelled) return;

      if (programsWorkspace) setWorkspace(programsWorkspace);
      setRefreshing(false);

      const [fullWorkspace, nextStats] = await Promise.all([
        fetchAdminProductWorkspace(),
        loadStats(),
      ]);
      if (cancelled) return;

      const resolvedWorkspace = fullWorkspace || programsWorkspace;
      if (fullWorkspace) setWorkspace(fullWorkspace);
      if (nextStats) setStats(nextStats);

      writeUiCache<AdminHomeCache>(CACHE_KEY, {
        workspace: resolvedWorkspace,
        stats: nextStats ?? stats,
      });
    };

    void load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (refreshing || !workspace) return;
    const timer = window.setTimeout(() => setShowCatalog(true), 300);
    return () => clearTimeout(timer);
  }, [refreshing, workspace]);

  useEffect(() => {
    const refreshIfStale = () => {
      if (getCachedAdminProductWorkspace() !== undefined) return;
      void fetchAdminProductWorkspace(undefined, { lite: true }).then((w) => {
        if (!w) return;
        setWorkspace(w);
        const existing = readAdminHomeCache();
        writeUiCache<AdminHomeCache>(CACHE_KEY, {
          workspace: w,
          stats: existing?.stats ?? stats,
        });
      });
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") refreshIfStale();
    };
    window.addEventListener("focus", refreshIfStale);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refreshIfStale);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [stats]);

  const assignedProducts = useMemo<AssignedProduct[]>(() => {
    const scope = buildSchoolAdminProductScope(workspace);
    const byCode = new Map(
      (workspace?.products || []).map((p) => [normalizeProductCode(p.code), p]),
    );

    return (scope?.products || []).map((product) => {
      const prod = byCode.get(normalizeProductCode(product.productCode));
      const posterUrl =
        String(prod?.posterUrl || product.posterUrl || "").trim() || undefined;
      const meta = posterUrl
        ? { posterUrl, updatedAt: prod?.updatedAt || product.updatedAt }
        : prod || product;

      return {
        productCode: product.productCode,
        productName: prod?.name || product.productName,
        structureType: product.structureType,
        posterUrl,
        posterCacheKey: productPosterCacheKey(meta),
      };
    });
  }, [workspace]);

  const openPaths = () => onNavigate("learning-paths");

  const openProduct = (productCode?: string) => {
    if (!productCode) {
      openPaths();
      return;
    }
    openLicensedProgram("admin", productCode, setLocation);
  };

  const myPrograms = useMemo(
    () => buildDashboardProgramTiles(assignedProducts, openProduct, { includeCatalog: false }).myPrograms,
    [assignedProducts],
  );

  const unsubscribedPrograms = useMemo(() => {
    if (!showCatalog) return [];
    return buildDashboardProgramTiles(assignedProducts, openProduct).unsubscribedPrograms;
  }, [assignedProducts, showCatalog]);

  const slides = useMemo(
    () => buildWelcomeBannerSlides(myPrograms, openPaths),
    [myPrograms],
  );

  const classCount = workspace?.classes?.length || stats.classes;
  const statsLine = refreshing && !workspace
    ? "Loading school overview…"
    : `${assignedProducts.length} products · ${stats.students} students · ${stats.teachers} teachers · ${classCount} classes`;

  return (
    <StreamingDashboardShell
      welcomeName={adminWelcomeName(schoolName, fullName)}
      roleCaption="School admin — students, teachers & learning library"
      slides={slides}
      myPrograms={myPrograms}
      centurySkillsPrograms={unsubscribedPrograms}
      centurySkillsSubtitle={CENTURY_SKILLS_SUBTITLE}
      statsLine={statsLine}
      onLogout={onLogout}
      onOpenPaths={openPaths}
      logoSize="md"
      embedded={embedded}
      loadingPrograms={refreshing && myPrograms.length === 0}
    />
  );
}
