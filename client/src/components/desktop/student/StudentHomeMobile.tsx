import { useCallback, useEffect, useMemo, useState } from "react";
import { CloudOff, Trophy } from "lucide-react";
import { Link, useLocation } from "wouter";
import { VdButton, VdLoading } from "@/components/desktop/ui/premium";
import { StreamingDashboardShell } from "@/components/desktop/StreamingDashboardShell";
import {
  assignedProductsFromScope,
  buildStudentProductScope,
} from "@/lib/paths-browse-scope";
import { fetchDashboardBootstrap } from "@/lib/dashboard-bootstrap";
import { getUser } from "@/lib/auth-utils";
import { fetchAuthUser } from "@/lib/auth-session";
import { hasAbacusAccess } from "@/lib/product-access";
import { MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";
import { withLmsAbacusAssignedProducts } from "@/lib/abacus-product";
import {
  buildDashboardProgramTiles,
  CENTURY_SKILLS_SUBTITLE,
  type AssignedProduct,
} from "@/lib/desktop/dashboard-tiles";
import { sortLicensedProductsByCatalogOrder } from "@/lib/products";
import {
  buildWelcomeBannerSlides,
  fetchDashboardBanners,
  type DashboardBannerFeed,
} from "@/lib/dashboard-banners";
import { usePageTitle } from "@/hooks/use-page-title";
import { applyDesktopAppShellClass } from "@/lib/desktop-app-shell";

function studentFirstName(fullName?: string): string {
  const name = String(fullName || "").trim();
  if (!name) return "Student";
  return name.split(/\s+/)[0] || "Student";
}

/** Student home — welcome banners + My Programs with poster fallbacks. */
export default function StudentHomeMobile() {
  usePageTitle("Home");
  const [, setLocation] = useLocation();
  const [portalUser, setPortalUser] = useState(() => getUser());
  const includeAbacus = hasAbacusAccess(portalUser);

  useEffect(() => {
    applyDesktopAppShellClass();
  }, []);

  useEffect(() => {
    void fetchAuthUser().then((user) => {
      if (user && typeof user === "object") setPortalUser(user as ReturnType<typeof getUser>);
    });
  }, []);

  const [loading, setLoading] = useState(true);
  const [bootstrap, setBootstrap] = useState<Awaited<ReturnType<typeof fetchDashboardBootstrap>>>(null);
  const [error, setError] = useState<string | null>(null);
  const [bannerFeed, setBannerFeed] = useState<DashboardBannerFeed | null>(null);

  useEffect(() => {
    void fetchDashboardBanners().then(setBannerFeed);
  }, []);

  const load = useCallback(async (isRefresh = false) => {
    if (!isRefresh) setLoading(true);
    setError(null);

    try {
      const data = await fetchDashboardBootstrap({ force: isRefresh });
      if (!data) {
        setError("Could not load your dashboard. Try again.");
        setBootstrap(null);
        return;
      }
      setBootstrap(data);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const displayName = studentFirstName(
    String(bootstrap?.user?.fullName || "") || undefined,
  );
  const studentCaption = bootstrap?.user?.educationStream
    ? `${String(bootstrap.user.educationStream)} — your learning space`
    : "Student — your learning space";

  const assignedProducts = useMemo<AssignedProduct[]>(() => {
    const studentScope = buildStudentProductScope(bootstrap);
    const fromScope = assignedProductsFromScope(studentScope);
    const showAbacus = includeAbacus && bootstrap != null;

    return sortLicensedProductsByCatalogOrder(
      withLmsAbacusAssignedProducts(
        fromScope.map((product) => ({
          productCode: product.productCode,
          productName: product.productName,
          structureType: product.structureType,
          posterUrl: product.posterUrl,
          posterCacheKey: product.posterUrl || product.updatedAt,
          sortOrder: product.sortOrder,
        })),
        showAbacus,
      ),
    );
  }, [bootstrap, includeAbacus]);

  const openPaths = useCallback(() => setLocation("/learning-paths"), [setLocation]);

  const openProduct = useCallback(
    (productCode?: string) => {
      if (!productCode) {
        openPaths();
        return;
      }
      openLicensedProgram("student", productCode, setLocation);
    },
    [openPaths, setLocation],
  );

  const { myPrograms, unsubscribedPrograms } = useMemo(() => {
    const showAbacus = includeAbacus && bootstrap != null;
    return buildDashboardProgramTiles(assignedProducts, openProduct, {
      includeAbacus: showAbacus,
      activeCatalogProducts: bootstrap?.productScope?.catalogProducts ?? null,
    });
  }, [assignedProducts, bootstrap, includeAbacus, openProduct]);

  const slides = useMemo(
    () =>
      buildWelcomeBannerSlides(myPrograms, openPaths, MY_PROGRAMS_LABEL, {
        feed: bannerFeed,
        onOpenProduct: openProduct,
      }),
    [bannerFeed, myPrograms, openPaths, openProduct],
  );

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("user");
    setLocation("/auth/login");
  };

  if (loading && !bootstrap) {
    return <VdLoading className="min-h-[50vh]" />;
  }

  if (error && !bootstrap) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 px-6 text-center">
        <CloudOff className="h-10 w-10" style={{ color: "var(--m-text-muted)" }} />
        <p style={{ color: "var(--m-text-muted)" }}>{error}</p>
        <VdButton label="Try again" onClick={() => void load()} className="!w-auto rounded-full px-5" />
      </div>
    );
  }

  return (
    <StreamingDashboardShell
      logoSize="lg"
      welcomeName={displayName}
      roleCaption={studentCaption}
      slides={slides}
      myPrograms={myPrograms}
      centurySkillsPrograms={unsubscribedPrograms}
      centurySkillsSubtitle={CENTURY_SKILLS_SUBTITLE}
      onLogout={handleLogout}
      onOpenPaths={openPaths}
      loadingPrograms={loading && myPrograms.length === 0}
    >
      <div className="mt-4 flex flex-wrap gap-2 px-1">
        <Link href="/student-exams">
          <span
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-[13px] font-semibold"
            style={{
              borderColor: "var(--m-border)",
              background: "var(--m-surface)",
              color: "var(--m-text)",
            }}
          >
            <Trophy className="h-4 w-4" />
            Online exams
          </span>
        </Link>
      </div>
    </StreamingDashboardShell>
  );
}
