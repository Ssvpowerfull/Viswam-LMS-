import { LoadError } from "@/components/LoadError";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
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
import { resolveProductPosterUrl } from "@/lib/media-url";

type AdminHomeCache = {
  workspace: ProductWorkspace | null;
};

const CACHE_KEY = ADMIN_HOME_UI_CACHE_KEY;

function abacusCenturyTile(options?: {
  locked?: boolean;
  onPress?: () => void;
  /** Catalog / assigned poster — preferred over the static branding asset. */
  posterUrl?: string;
  posterCacheKey?: string;
}): DashTile | null {
  const entry = PLATFORM_PRODUCT_CATALOG.find((item) => item.key === "abacus");
  if (!entry) return null;
  const locked = options?.locked !== false;
  const staticPoster = entry.image;
  const posterFromDb = resolveProductPosterUrl(
    options?.posterUrl,
    options?.posterCacheKey || options?.posterUrl,
  );
  return {
    key: entry.key,
    name: entry.name,
    subtitle: entry.subtitle,
    gradient: entry.gradient,
    icon: entry.icon,
    image: posterFromDb || staticPoster,
    fallbackImage: posterFromDb && staticPoster ? staticPoster : undefined,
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
  const [loading, setLoading] = useState(() => !workspace);
  const [bannerFeed, setBannerFeed] = useState<DashboardBannerFeed | null>(null);

  useEffect(() => {
    void fetchDashboardBanners().then(setBannerFeed);
  }, []);

  const productScope = useMemo(
    () => buildSchoolAdminProductScope(workspace),
    [workspace],
  );

  // fetchAdminProductWorkspace returns null only when the request failed (HUI-042).
  const [workspaceError, setWorkspaceError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      setWorkspaceError("");
      const cachedWorkspace = getCachedAdminProductWorkspace();
      if (cachedWorkspace) {
        setWorkspace(cachedWorkspace);
        setLoading(false);
      } else {
        setLoading(true);
      }

      let reached = true;
      const resolvedWorkspace = await fetchAdminProductWorkspace(
        undefined,
        cachedWorkspace ? { force: true } : undefined,
      ).catch(() => {
        reached = false;
        return null;
      });
      if (cancelled) return;

      setLoading(false);
      if (!resolvedWorkspace) {
        // keep any cached copy on screen and never overwrite the cache with null
        if (!cachedWorkspace) setWorkspaceError(`Could not load your licensed programs.${reached ? "" : " Check your connection and try again."}`);
        return;
      }
      setWorkspace(resolvedWorkspace);
      prefetchAdminLearningPathRows();
      writeUiCache<AdminHomeCache>(CACHE_KEY, {
        workspace: resolvedWorkspace,
      });
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(() => {
    const refreshIfStale = () => {
      void fetchAdminProductWorkspace(undefined, { force: true }).then((w) => {
        if (!w) return;
        setWorkspace(w);
        writeUiCache<AdminHomeCache>(CACHE_KEY, {
          workspace: w,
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
  }, []);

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

  // School Admin always treats Abacus as licensed under 21st Century Skills
  // (My Programs stays curriculum-only; Abacus opens from this rail).
  const schoolHasAbacus = true;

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

  const { myPrograms, unsubscribedPrograms, vocationalCourses, edutalks } = useMemo(() => {
    const catalog =
      workspace?.catalogProducts ?? productScope?.catalogProducts ?? null;

    const tiles = buildDashboardProgramTiles(assignedProducts, openProduct, {
      includeAbacus: false,
      activeCatalogProducts: catalog,
    });

    const curriculumPrograms = tiles.myPrograms.filter(
      (tile) => !isAbacusProductRef(tile.key, tile.name),
    );

    // Never keep Abacus under “not yet licensed” when the school has it.
    const centuryWithoutAbacus = tiles.unsubscribedPrograms.filter(
      (tile) => !isAbacusProductRef(tile.key, tile.name),
    );
    const abacusProduct = assignedProducts.find((product) =>
      isAbacusProductRef(product.productCode, product.productName),
    );
    const catalogAbacus = (catalog || []).find((product) =>
      isAbacusProductRef(product.productCode, product.productName),
    );
    const abacusPosterUrl =
      abacusProduct?.posterUrl || catalogAbacus?.posterUrl || undefined;
    const abacusPosterCacheKey =
      abacusProduct?.posterCacheKey ||
      catalogAbacus?.posterUrl ||
      abacusPosterUrl;
    const abacusTile = abacusCenturyTile(
      schoolHasAbacus
        ? {
            locked: false,
            posterUrl: abacusPosterUrl,
            posterCacheKey: abacusPosterCacheKey,
            onPress: () =>
              openProduct(
                abacusProduct?.productCode || LMS_ABACUS_ASSIGNED_PRODUCT.productCode,
              ),
          }
        : {
            locked: true,
            posterUrl: abacusPosterUrl,
            posterCacheKey: abacusPosterCacheKey,
          },
    );

    if (schoolHasAbacus && abacusTile) {
      return {
        myPrograms: [abacusTile, ...curriculumPrograms],
        unsubscribedPrograms: centuryWithoutAbacus,
        vocationalCourses: tiles.vocationalCourses,
        edutalks: tiles.edutalks,
      };
    }

    return {
      myPrograms: curriculumPrograms,
      unsubscribedPrograms: abacusTile
        ? [...centuryWithoutAbacus, abacusTile]
        : centuryWithoutAbacus,
      vocationalCourses: tiles.vocationalCourses,
      edutalks: tiles.edutalks,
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

  return (
    <StreamingDashboardShell
      welcomeName={adminWelcomeName(schoolName, fullName)}
      roleCaption="School admin — students, teachers & learning library"
      slides={slides}
      myPrograms={myPrograms}
      vocationalCourses={vocationalCourses}
      edutalks={edutalks}
      centurySkillsPrograms={unsubscribedPrograms}
      centurySkillsSubtitle={CENTURY_SKILLS_SUBTITLE}
      onLogout={onLogout}
      onOpenPaths={openPaths}
      logoSize="md"
      embedded={embedded}
      loadingPrograms={loading && myPrograms.length === 0}
    >
      {workspaceError ? (
        <LoadError className="mx-4 mb-4" message={workspaceError} onRetry={() => setReloadKey((k) => k + 1)} />
      ) : null}
    </StreamingDashboardShell>
  );
}
