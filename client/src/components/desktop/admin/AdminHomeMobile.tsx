import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { API_BASE_URL } from "@/lib/api-config";
import { prefetchAdminLearningPathRows } from "@/lib/teacher-api";
import {
  fetchAdminProductWorkspace,
  getCachedAdminProductWorkspace,
  ADMIN_HOME_UI_CACHE_KEY,
  buildSchoolAdminProductScope,
  sortLicensedProductsByCatalogOrder,
  type ProductWorkspace,
} from "@/lib/products";
import { isAbacusProductRef } from "@/lib/abacus-product";
import {
  buildDashboardProgramTiles,
  type AssignedProduct,
  CENTURY_SKILLS_SUBTITLE,
} from "@/lib/desktop/dashboard-tiles";
import { buildWelcomeBannerSlides, fetchDashboardBanners, type DashboardBannerFeed } from "@/lib/dashboard-banners";
import { StreamingDashboardShell } from "@/components/desktop/StreamingDashboardShell";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { assignedProductsFromScope } from "@/lib/paths-browse-scope";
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

/** Desktop admin home — parity with mobile AdminHomeHub. */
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
  const [loading, setLoading] = useState(() => !workspace);
  const [bannerFeed, setBannerFeed] = useState<DashboardBannerFeed | null>(null);

  useEffect(() => {
    void fetchDashboardBanners().then(setBannerFeed);
  }, []);

  const productScope = useMemo(
    () => buildSchoolAdminProductScope(workspace),
    [workspace],
  );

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
      const cachedWorkspace = getCachedAdminProductWorkspace();
      if (cachedWorkspace) {
        setWorkspace(cachedWorkspace);
        setLoading(false);
      } else {
        setLoading(true);
      }

      const [resolvedWorkspace, nextStats] = await Promise.all([
        fetchAdminProductWorkspace(undefined, cachedWorkspace ? { force: true } : undefined),
        loadStats(),
      ]);
      if (cancelled) return;

      if (resolvedWorkspace) setWorkspace(resolvedWorkspace);
      if (nextStats) setStats(nextStats);
      setLoading(false);
      prefetchAdminLearningPathRows();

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
    const refreshIfStale = () => {
      void fetchAdminProductWorkspace(undefined, { force: true }).then((w) => {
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

  const assignedProducts = useMemo<AssignedProduct[]>(
    () =>
      sortLicensedProductsByCatalogOrder(
        assignedProductsFromScope(productScope)
          .filter((product) => !isAbacusProductRef(product.productCode, product.productName))
          .map((product) => ({
            productCode: product.productCode,
            productName: product.productName,
            structureType: product.structureType,
            posterUrl: product.posterUrl,
            posterCacheKey: product.posterUrl || product.updatedAt,
            sortOrder: product.sortOrder,
          })),
      ),
    [productScope],
  );

  const openPaths = useCallback(() => onNavigate("learning-paths"), [onNavigate]);

  const openProduct = useCallback(
    (productCode?: string) => {
      if (!productCode) {
        openPaths();
        return;
      }
      openLicensedProgram("admin", productCode, setLocation);
    },
    [openPaths, setLocation],
  );

  const { myPrograms, unsubscribedPrograms } = useMemo(() => {
    const tiles = buildDashboardProgramTiles(assignedProducts, openProduct, {
      // Prefer live workspace catalog so Century Skills still works with zero licenses.
      activeCatalogProducts:
        workspace?.catalogProducts ?? productScope?.catalogProducts ?? null,
    });
    return {
      myPrograms: tiles.myPrograms,
      // Abacus is not part of school-admin LMS — keep it out of 21st Century Skills too.
      unsubscribedPrograms: tiles.unsubscribedPrograms.filter(
        (tile) => !isAbacusProductRef(tile.key, tile.name),
      ),
    };
  }, [assignedProducts, openProduct, workspace?.catalogProducts, productScope?.catalogProducts]);

  const slides = useMemo(
    () => buildWelcomeBannerSlides(myPrograms, openPaths, "My Programs", { feed: bannerFeed, onOpenProduct: openProduct }),
    [myPrograms, openPaths, openProduct, bannerFeed],
  );

  return (
    <StreamingDashboardShell
      welcomeName={adminWelcomeName(schoolName, fullName)}
      roleCaption="School admin — students, teachers & learning library"
      slides={slides}
      myPrograms={myPrograms}
      centurySkillsPrograms={unsubscribedPrograms}
      centurySkillsSubtitle={CENTURY_SKILLS_SUBTITLE}
      onLogout={onLogout}
      onOpenPaths={openPaths}
      logoSize="md"
      embedded={embedded}
      loadingPrograms={loading && myPrograms.length === 0}
    />
  );
}
