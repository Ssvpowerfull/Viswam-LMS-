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
import { isAbacusProductRef, LMS_ABACUS_ASSIGNED_PRODUCT } from "@/lib/abacus-product";
import {
  buildDashboardProgramTiles,
  PLATFORM_PRODUCT_CATALOG,
  type AssignedProduct,
  CENTURY_SKILLS_SUBTITLE,
} from "@/lib/desktop/dashboard-tiles";
import type { DashTile } from "@/components/desktop/StreamingDashboardShell";
import { buildWelcomeBannerSlides, fetchDashboardBanners, type DashboardBannerFeed } from "@/lib/dashboard-banners";
import { StreamingDashboardShell } from "@/components/desktop/StreamingDashboardShell";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { assignedProductsFromScope } from "@/lib/paths-browse-scope";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";
import {
  VdHero,
  VdStatCard,
  VdStatsStrip,
} from "@/components/desktop/ui/premium";
import {
  BookOpen,
  School,
  Users,
} from "lucide-react";

type Stats = { students: number; teachers: number; classes: number };

type AdminHomeCache = {
  workspace: ProductWorkspace | null;
  stats: Stats;
};

const CACHE_KEY = ADMIN_HOME_UI_CACHE_KEY;

function abacusCenturyTile(options?: {
  locked?: boolean;
  onPress?: () => void;
}): DashTile | null {
  const entry = PLATFORM_PRODUCT_CATALOG.find((item) => item.key === "abacus");
  if (!entry) return null;
  const locked = options?.locked !== false;
  return {
    key: entry.key,
    name: entry.name,
    subtitle: entry.subtitle,
    gradient: entry.gradient,
    icon: entry.icon,
    image: entry.image,
    locked,
    onPress: locked ? undefined : options?.onPress,
  };
}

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
        assignedProductsFromScope(productScope).map((product) => ({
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

  const schoolHasAbacus = useMemo(
    () =>
      assignedProducts.some((product) =>
        isAbacusProductRef(product.productCode, product.productName),
      ),
    [assignedProducts],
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
    const catalog =
      workspace?.catalogProducts ?? productScope?.catalogProducts ?? null;

    const tiles = buildDashboardProgramTiles(assignedProducts, openProduct, {
      // School-admin My Programs is curriculum-only — Abacus is forced under
      // 21st Century Skills below (locked or unlocked).
      includeAbacus: false,
      activeCatalogProducts: catalog,
    });

    const myPrograms = tiles.myPrograms.filter(
      (tile) => !isAbacusProductRef(tile.key, tile.name),
    );

    // Strip any catalog-derived Abacus, then always inject one so it shows even
    // while the live catalog is still null / omits ABACUS.
    const centuryWithoutAbacus = tiles.unsubscribedPrograms.filter(
      (tile) => !isAbacusProductRef(tile.key, tile.name),
    );
    const abacusProduct = assignedProducts.find((product) =>
      isAbacusProductRef(product.productCode, product.productName),
    );
    const abacusTile = abacusCenturyTile(
      schoolHasAbacus
        ? {
            locked: false,
            onPress: () =>
              openProduct(
                abacusProduct?.productCode || LMS_ABACUS_ASSIGNED_PRODUCT.productCode,
              ),
          }
        : { locked: true },
    );

    return {
      myPrograms,
      unsubscribedPrograms: abacusTile
        ? [...centuryWithoutAbacus, abacusTile]
        : centuryWithoutAbacus,
    };
  }, [
    assignedProducts,
    openProduct,
    schoolHasAbacus,
    workspace?.catalogProducts,
    productScope?.catalogProducts,
  ]);

  const slides = useMemo(
    () => buildWelcomeBannerSlides(myPrograms, openPaths, "My Programs", { feed: bannerFeed, onOpenProduct: openProduct }),
    [myPrograms, openPaths, openProduct, bannerFeed],
  );

  const statCards = useMemo(
    () => [
      {
        label: "Students",
        value: stats.students,
        hint: "Active learners in your institution",
        icon: School,
        accent: "navy" as const,
      },
      {
        label: "Teachers",
        value: stats.teachers,
        hint: "Faculty members with assigned access",
        icon: Users,
        accent: "emerald" as const,
      },
      {
        label: "Classes",
        value: stats.classes,
        hint: "Sections currently mapped to programs",
        icon: BookOpen,
        accent: "gold" as const,
      },
    ],
    [stats.classes, stats.students, stats.teachers],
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
    >
      <VdHero gradient="emerald" className="mt-4">
        <div className="relative z-[1]">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-[42rem]">
              <div className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wide text-white/90">
                School Command Center
              </div>
              <h2 className="mt-3 text-[28px] font-extrabold leading-tight text-white">
                Run academics, people, and programs from one premium dashboard
              </h2>
              <p className="mt-2 max-w-[36rem] text-sm leading-relaxed text-white/80">
                Review institution health, open key workflows faster, and keep teaching operations
                moving without losing context.
              </p>
            </div>
            <div className="min-w-[220px] rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm">
              <div className="text-xs font-semibold uppercase tracking-wide text-white/75">
                Library footprint
              </div>
              <div className="mt-2 text-3xl font-extrabold text-white">{myPrograms.length}</div>
              <div className="text-xs text-white/75">
                licensed program{myPrograms.length === 1 ? "" : "s"} available now
              </div>
            </div>
          </div>

          <VdStatsStrip
            className="mt-5 !border-white/15 !bg-white/10 [&_.vd-stats-strip-label]:!text-white/75 [&_.vd-stats-strip-value]:!text-white"
            items={[
              { label: "Students", value: stats.students },
              { label: "Teachers", value: stats.teachers },
              { label: "Classes", value: stats.classes },
            ]}
          />
        </div>
      </VdHero>

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {statCards.map((card) => (
          <VdStatCard
            key={card.label}
            label={card.label}
            value={card.value}
            hint={card.hint}
            icon={card.icon}
            accent={card.accent}
          />
        ))}
      </div>
    </StreamingDashboardShell>
  );
}
