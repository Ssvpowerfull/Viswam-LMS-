import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchTeacherDashboard, prefetchTeacherLearningPathRows, type TeacherProductScope } from "@/lib/teacher-api";
import {
  buildDashboardProgramTiles,
  CENTURY_SKILLS_SUBTITLE,
  type AssignedProduct,
} from "@/lib/desktop/dashboard-tiles";
import { buildWelcomeBannerSlides, fetchDashboardBanners, type DashboardBannerFeed } from "@/lib/dashboard-banners";
import { StreamingDashboardShell } from "@/components/desktop/StreamingDashboardShell";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { getUser } from "@/lib/auth-utils";
import { fetchAuthUser } from "@/lib/auth-session";
import { hasAbacusAccess } from "@/lib/product-access";
import { useLocation } from "wouter";
import { assignedProductsFromScope } from "@/lib/paths-browse-scope";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";
import { withLmsAbacusAssignedProducts } from "@/lib/abacus-product";
import { sortLicensedProductsByCatalogOrder } from "@/lib/products";

type TeacherHomeCache = {
  stats: Record<string, number>;
  scope: TeacherProductScope | null;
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
  productScope: productScopeProp,
  stats: statsProp,
  embedded = false,
}: {
  email?: string;
  fullName?: string;
  onNavigate: (tab: string) => void;
  onLogout: () => void;
  /** When provided (desktop shell), skip a separate dashboard fetch. */
  productScope?: TeacherProductScope | null;
  stats?: Record<string, number>;
  /** Inside the web teacher portal: hide the shell's own logo/sign-out bar. */
  embedded?: boolean;
}) {
  const [, setLocation] = useLocation();
  const [navUser, setNavUser] = useState(() => getUser());
  const desktop = isDesktopApp();

  useEffect(() => {
    void fetchAuthUser().then((user) => {
      if (user && typeof user === "object") setNavUser(user as ReturnType<typeof getUser>);
    });
  }, []);
  const cached = desktop ? null : readUiCache<TeacherHomeCache>(CACHE_KEY);
  const [scope, setScope] = useState<TeacherProductScope | null>(
    productScopeProp ?? cached?.scope ?? null,
  );
  const [stats, setStats] = useState<Record<string, number>>(
    statsProp ?? cached?.stats ?? {},
  );
  const [loading, setLoading] = useState(
    () => productScopeProp === undefined && (desktop ? true : !cached?.scope),
  );
  const [bannerFeed, setBannerFeed] = useState<DashboardBannerFeed | null>(null);

  useEffect(() => {
    void fetchDashboardBanners().then(setBannerFeed);
  }, []);

  useEffect(() => {
    if (productScopeProp !== undefined) {
      setScope(productScopeProp);
      setLoading(false);
    }
  }, [productScopeProp]);

  useEffect(() => {
    if (statsProp !== undefined) {
      setStats(statsProp);
    }
  }, [statsProp]);

  useEffect(() => {
    if (productScopeProp !== undefined) return;
    let cancelled = false;
    const load = async () => {
      const data = await fetchTeacherDashboard().catch(() => null);
      if (cancelled) return;
      const nextStats = data?.stats || {};
      const nextScope = data?.productScope || null;
      setStats(nextStats);
      setScope(nextScope);
      setLoading(false);
      writeUiCache<TeacherHomeCache>(CACHE_KEY, {
        stats: nextStats,
        scope: nextScope,
      });
      prefetchTeacherLearningPathRows();
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [productScopeProp]);

  useEffect(() => {
    if (!desktop || productScopeProp !== undefined) return;
    const refresh = () => {
      void fetchTeacherDashboard().then((data) => {
        if (!data) return;
        setStats(data.stats || {});
        setScope(data.productScope || null);
      });
    };
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [desktop, productScopeProp]);

  const includeAbacus = hasAbacusAccess(navUser);
  // Wait for product scope before injecting Abacus — avoids a ~1s flash of the
  // bundled static poster before the API posterUrl arrives.
  const showAbacus = includeAbacus && scope != null;

  const assignedProducts = useMemo<AssignedProduct[]>(() => {
    return sortLicensedProductsByCatalogOrder(
      withLmsAbacusAssignedProducts(
        assignedProductsFromScope(scope).map((p) => ({
          productCode: p.productCode,
          productName: p.productName,
          structureType: p.structureType,
          posterUrl: p.posterUrl,
          posterCacheKey: p.posterUrl || p.updatedAt,
          sortOrder: p.sortOrder,
        })),
        showAbacus,
      ),
      undefined,
    );
  }, [showAbacus, scope]);

  const openContent = useCallback(() => onNavigate("content"), [onNavigate]);

  const openProduct = useCallback(
    (productCode?: string) => {
      if (!productCode) {
        openContent();
        return;
      }
      openLicensedProgram("teacher", productCode, setLocation);
    },
    [openContent, setLocation],
  );

  const { myPrograms, unsubscribedPrograms, vocationalCourses, edutalks } = useMemo(
    () =>
      buildDashboardProgramTiles(assignedProducts, openProduct, {
        includeAbacus: showAbacus,
        activeCatalogProducts: scope?.catalogProducts ?? null,
      }),
    [assignedProducts, showAbacus, openProduct, scope?.catalogProducts],
  );

  const slides = useMemo(
    () =>
      buildWelcomeBannerSlides(myPrograms, openContent, "My Programs", {
        feed: bannerFeed,
        onOpenProduct: openProduct,
      }),
    [myPrograms, openContent, openProduct, bannerFeed],
  );

  if (loading && !scope && productScopeProp === undefined) {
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
      logoSize="lg"
      welcomeName={teacherDisplayName(fullName, email)}
      roleCaption={`${email || "Teacher"} — classes, content & offline learning`}
      slides={slides}
      myPrograms={myPrograms}
      vocationalCourses={vocationalCourses}
      edutalks={edutalks}
      centurySkillsPrograms={unsubscribedPrograms}
      centurySkillsSubtitle={CENTURY_SKILLS_SUBTITLE}
      onLogout={onLogout}
      onOpenPaths={openContent}
      embedded={embedded}
    />
  );
}
