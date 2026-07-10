import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchTeacherDashboard, prefetchTeacherLearningPathRows, type TeacherProductScope } from "@/lib/teacher-api";
import {
  buildDashboardProgramTiles,
  buildWelcomeBannerSlides,
  type AssignedProduct,
} from "@/lib/desktop/dashboard-tiles";
import { StreamingDashboardShell } from "@/components/desktop/StreamingDashboardShell";
import { readUiCache, writeUiCache } from "@/lib/desktop/ui-cache";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { getUser } from "@/lib/auth-utils";
import { fetchAuthUser } from "@/lib/auth-session";
import { switchToAbacusPortal, shouldShowAbacusPortalEntry } from "@/lib/product-access";
import { useLocation } from "wouter";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";
import { filterOutAbacusProducts } from "@/lib/abacus-product";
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
}: {
  email?: string;
  fullName?: string;
  onNavigate: (tab: string) => void;
  onLogout: () => void;
  /** When provided (desktop shell), skip a separate dashboard fetch. */
  productScope?: TeacherProductScope | null;
  stats?: Record<string, number>;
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

  const assignedProducts = useMemo<AssignedProduct[]>(() => {
    return sortLicensedProductsByCatalogOrder(
      filterOutAbacusProducts(
        (scope?.products || []).map((p) => ({
          productCode: p.productCode,
          productName: p.productName,
          structureType: p.structureType,
          posterUrl: p.posterUrl,
          posterCacheKey: p.posterUrl || p.updatedAt,
          sortOrder: p.sortOrder,
        })),
      ),
      undefined,
    );
  }, [scope]);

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

  const { myPrograms } = useMemo(
    () => buildDashboardProgramTiles(assignedProducts, openProduct),
    [assignedProducts, openProduct],
  );

  const slides = useMemo(
    () => buildWelcomeBannerSlides(myPrograms, openContent),
    [myPrograms, openContent],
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
      onLogout={onLogout}
      onOpenPaths={openContent}
      onOpenAbacus={
        shouldShowAbacusPortalEntry(navUser)
          ? () => setLocation(switchToAbacusPortal(navUser?.role))
          : undefined
      }
    />
  );
}
