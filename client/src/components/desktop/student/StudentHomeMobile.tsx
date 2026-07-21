import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Lock,
  Play,
  RefreshCw,
  CloudOff,
  Trophy,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import {
  VdPage,
  VdTopBar,
  VdWelcomeHeader,
  VdHero,
  VdSectionTitle,
  VdLoading,
  VdButton,
  VdIconButton,
} from "@/components/desktop/ui/premium";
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
  CENTURY_SKILLS_LABEL,
  CENTURY_SKILLS_SUBTITLE,
} from "@/lib/desktop/dashboard-tiles";
import { sortLicensedProductsByCatalogOrder } from "@/lib/products";
import { cn } from "@/lib/utils";
import { usePageTitle } from "@/hooks/use-page-title";
import { applyDesktopAppShellClass } from "@/lib/desktop-app-shell";

function studentFirstName(fullName?: string): string {
  const name = String(fullName || "").trim();
  if (!name) return "Student";
  return name.split(/\s+/)[0] || "Student";
}

/** Student home — desktop (.exe): welcome + My Programs (subjects / OTT live on their own tabs). */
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
  const [refreshing, setRefreshing] = useState(false);
  const [bootstrap, setBootstrap] = useState<Awaited<ReturnType<typeof fetchDashboardBootstrap>>>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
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
      setRefreshing(false);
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

  const { myPrograms, unsubscribedPrograms } = useMemo(() => {
    const studentScope = buildStudentProductScope(bootstrap);
    const fromScope = assignedProductsFromScope(studentScope);
    const showAbacus = includeAbacus && bootstrap != null;

    const assigned = sortLicensedProductsByCatalogOrder(
      withLmsAbacusAssignedProducts(fromScope, showAbacus),
    );

    return buildDashboardProgramTiles(
      assigned,
      (productCode) => openLicensedProgram("student", productCode, setLocation),
      {
        includeAbacus: showAbacus,
        activeCatalogProducts: bootstrap?.productScope?.catalogProducts ?? null,
      },
    );
  }, [bootstrap, includeAbacus, setLocation]);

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
    <VdPage>
      <VdTopBar
        onLogout={handleLogout}
        actions={
          <VdIconButton
            label="Refresh dashboard"
            icon={RefreshCw}
            disabled={refreshing}
            onClick={() => void load(true)}
            className={cn(refreshing && "[&_svg]:animate-spin")}
          />
        }
      />

      <VdWelcomeHeader name={displayName} caption={studentCaption} className="mt-2" />

      <VdHero
        gradient="navy"
        className="mt-4 !bg-gradient-to-br !from-[#080d1a] !via-[#0e1a30] !to-[#131f3a]"
      >
        <p className="text-sm leading-relaxed text-white/85">
          {bootstrap?.user?.educationStream
            ? `${String(bootstrap.user.educationStream)} — open a program to continue`
            : "Open a program to continue learning"}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/learning-paths">
            <span
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2.5 text-[13px] font-bold"
              style={{ color: "#0B1F3A" }}
            >
              <Play className="h-4 w-4" />
              Continue learning
            </span>
          </Link>
          <Link href="/student-exams">
            <span
              className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-[13px] font-semibold text-white"
              style={{ borderColor: "rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.12)" }}
            >
              <Trophy className="h-4 w-4" />
              Online exams
            </span>
          </Link>
        </div>
      </VdHero>

      {myPrograms.length > 0 ? (
        <section className="mt-6">
          <VdSectionTitle subtitle="Licensed programs for your school" className="mb-2.5 px-1">
            {MY_PROGRAMS_LABEL}
          </VdSectionTitle>
          <div className="vd-program-rail">
            {myPrograms.map((tile) => (
              <button
                key={tile.key}
                type="button"
                onClick={tile.onPress}
                className="vd-program-tile"
              >
                <div
                  className="vd-program-poster"
                  style={{ background: tile.gradient }}
                >
                  {tile.image ? (
                    <img src={tile.image} alt="" />
                  ) : (
                    <tile.icon className="relative z-[1] h-7 w-7 text-white/90" />
                  )}
                </div>
                <div className="vd-program-tile-title">{tile.name}</div>
                <div className="vd-program-tile-sub">{tile.subtitle}</div>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {unsubscribedPrograms.length > 0 ? (
        <section className="mt-6">
          <VdSectionTitle subtitle={CENTURY_SKILLS_SUBTITLE} className="mb-2.5 px-1">
            {CENTURY_SKILLS_LABEL}
          </VdSectionTitle>
          <div className="vd-program-rail">
            {unsubscribedPrograms.map((tile) => (
              <div key={tile.key} className="vd-program-tile" style={{ opacity: 0.45 }}>
                <div
                  className="vd-program-poster"
                  style={{ background: tile.gradient }}
                >
                  {tile.image ? (
                    <img src={tile.image} alt="" />
                  ) : (
                    <tile.icon className="relative z-[1] h-7 w-7 text-white/90" />
                  )}
                  <div
                    className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full"
                    style={{ background: "rgba(0,0,0,0.45)" }}
                  >
                    <Lock className="h-3 w-3 text-white" />
                  </div>
                </div>
                <div className="vd-program-tile-title">{tile.name}</div>
                <div className="vd-program-tile-sub">{tile.subtitle}</div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </VdPage>
  );
}
