import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Redirect, useLocation, useSearch } from "wouter";
import {
  filterOutAbacusLearningPathRows,
  filterOutAbacusProducts,
  isAbacusProductRef,
} from "@/lib/abacus-product";
import type { Product } from "@/lib/products";
import {
  loadStreamingLearningPathCatalog,
  peekStreamingLearningPathProducts,
  toBrowseProducts,
} from "@/lib/learning-paths-catalog";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import type { TeacherProductScope } from "@/lib/teacher-api";
import { StreamingLearningPathsBrowse } from "@/components/super-admin/StreamingLearningPathsBrowse";
import { LearningPathItemActionsDialog } from "@/components/desktop/teacher/LearningPathItemActionsDialog";
import { adminProgramsTabUrl, MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";
import { LMS_ABACUS_ROUTES } from "@/lib/lms-abacus-routes";
import { VdHero, VdSectionTitle } from "@/components/desktop/ui/premium";

const CACHE_KEY = "admin-my-programs";
const STALE_MS = 15_000;

function readCache(): LearningPathContentRow[] | null {
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LearningPathContentRow[];
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(rows: LearningPathContentRow[]) {
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify(rows));
  } catch {
    /* ignore */
  }
}

export default function AdminLearningPathsStreaming() {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const q = search.startsWith("?") ? search.slice(1) : search;
  const initialProductCode = new URLSearchParams(q).get("product")?.trim() || undefined;

  const onProductCodeChange = useCallback(
    (productCode: string | null) => {
      const next = adminProgramsTabUrl(productCode || undefined);
      const cur = `${window.location.pathname}${window.location.search}`;
      if (cur === next) return;
      setLocation(next);
    },
    [setLocation],
  );

  // Legacy deep-links used My Programs ?product=ABACUS — Abacus has its own hub now.
  if (initialProductCode && isAbacusProductRef(initialProductCode)) {
    return <Redirect href={LMS_ABACUS_ROUTES.admin.hub} />;
  }

  const cachedRows = readCache();
  // School admin never browses Abacus from LMS My Programs.
  const warmProducts = peekStreamingLearningPathProducts("admin", false);
  const initialProducts = toBrowseProducts(warmProducts);
  const hasWarmData = Boolean(initialProducts.length || cachedRows?.length);

  const [loading, setLoading] = useState(!hasWarmData);
  const [rows, setRows] = useState<LearningPathContentRow[]>(cachedRows ?? []);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [licensedScope, setLicensedScope] = useState<TeacherProductScope | null>(null);
  const [preview, setPreview] = useState<LearningPathContentRow | null>(null);
  const lastLoadedAtRef = useRef(0);
  const refreshInFlightRef = useRef(false);

  const applyCatalog = useCallback(
    (catalog: Awaited<ReturnType<typeof loadStreamingLearningPathCatalog>> | null) => {
      if (!catalog) return;
      setProducts(toBrowseProducts(catalog.products, catalog.workspace));
      setRows(catalog.items);
      setLicensedScope(catalog.teacherScope);
      if (catalog.items.length) writeCache(catalog.items);
      lastLoadedAtRef.current = Date.now();
    },
    [],
  );

  const warmProductCount = warmProducts.length;
  const cachedRowCount = cachedRows?.length ?? 0;

  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    try {
      sessionStorage.removeItem(CACHE_KEY);
    } catch {
      /* ignore */
    }

    if (warmProductCount || cachedRowCount) {
      if (warmProductCount) {
        setProducts(toBrowseProducts(peekStreamingLearningPathProducts("admin", false)));
      }
      setLoading(false);
    } else {
      setLoading(true);
    }

    setLoadError("");
    const catalog = await loadStreamingLearningPathCatalog("admin", {
      includeAbacus: false,
    }).catch((err: unknown) => {
      setLoadError(loadErrorMessage(err, "your programs"));
      return null;
    });
    applyCatalog(catalog);
    setLoading(false);
  }, [applyCatalog, cachedRowCount, warmProductCount]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const refreshIfStale = () => {
      if (refreshInFlightRef.current) return;
      if (Date.now() - lastLoadedAtRef.current < STALE_MS) return;
      refreshInFlightRef.current = true;
      void loadStreamingLearningPathCatalog("admin", { includeAbacus: false })
        .then((catalog) => applyCatalog(catalog))
        // background refresh: keep the last good catalog on screen; the first load reports failures
        .catch(() => undefined)
        .finally(() => {
          refreshInFlightRef.current = false;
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
  }, [applyCatalog]);

  const browseProducts = useMemo(() => filterOutAbacusProducts(products), [products]);
  const viswamRows = useMemo(() => filterOutAbacusLearningPathRows(rows), [rows]);

  return (
    <div className="vd-content flex min-h-[calc(100dvh-5rem)] flex-col px-4 pb-28 pt-3 sm:px-6">
      <VdHero gradient="navy" className="mb-6 !bg-gradient-to-br !from-[#080d1a] !via-[#0e1a30] !to-[#131f3a]">
        <div className="relative z-[1]">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#f3d27c]">
            <span className="h-2 w-2 rounded-full bg-[#f3d27c]" />
            SkillHour Learning
          </div>
          <h1 className="mt-4 text-[40px] font-extrabold leading-none tracking-[-0.03em] text-[#f3d27c]">
            {MY_PROGRAMS_LABEL}
          </h1>
          <p className="mt-3 max-w-[34rem] text-lg leading-relaxed text-white">
            Your licensed learning universe, organised and ready to explore.
          </p>
          <div className="mt-6 h-px w-full bg-white/12" />
          <div className="mt-5 grid grid-cols-2 gap-4 md:max-w-[28rem]">
            <div>
              <div className="text-4xl font-extrabold text-white">{loadError && !rows.length ? "—" : browseProducts.length}</div>
              <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white/70">
                Programs
              </div>
            </div>
            <div className="border-l border-white/12 pl-5">
              <div className="text-4xl font-extrabold text-white">{loadError && !rows.length ? "—" : "Ready"}</div>
              <div className="mt-1 text-[11px] font-bold uppercase tracking-[0.16em] text-white/70">
                Your learning space
              </div>
            </div>
          </div>
        </div>
      </VdHero>

      <VdSectionTitle
        className="mb-4"
        subtitle="Tap a program to continue your learning journey"
      >
        Your collection
      </VdSectionTitle>

      {loadError && !rows.length ? (
        <LoadError className="mb-4" message={loadError} onRetry={() => void load()} />
      ) : null}
      {loadError && !rows.length ? null : (
      <StreamingLearningPathsBrowse
        className="my-programs-desktop-browse min-h-[calc(100dvh-7.5rem)]"
        items={viswamRows}
        products={browseProducts}
        drillDown="topic"
        mobileLayout
        keepEmptyProducts={false}
        initialProductCode={initialProductCode}
        productsPanelTitle="Your collection"
        productsPanelSubtitle="Tap a program to continue your learning journey"
        loading={loading}
        loadingLabel={`Loading ${MY_PROGRAMS_LABEL.toLowerCase()}…`}
        onOpen={(row) => setPreview(row)}
        onProductCodeChange={onProductCodeChange}
        pathsAudience="admin"
        licensedScope={licensedScope}
        folderReferenceItems={rows}
      />
      )}

      <LearningPathItemActionsDialog
        row={preview}
        open={!!preview}
        onClose={() => setPreview(null)}
        ottAudience="admin"
      />
    </div>
  );
}
