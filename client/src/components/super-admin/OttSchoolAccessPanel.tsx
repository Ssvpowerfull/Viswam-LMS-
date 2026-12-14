import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { Loader2, Search, X } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { OttSchoolAccessEditor } from "@/components/super-admin/OttSchoolAccessEditor";
import { OttMonthlyQuotaCard } from "@/components/ott/OttMonthlyQuotaCard";
import { SaButton, SaChipRow, SaField, SaSectionTitle } from "@/components/desktop/superadmin/ui";
import {
  fetchOttSchools,
  fetchSchoolOttAccessVideos,
  fetchSchoolOttRestrictions,
  saveSchoolOttRestrictions,
  type OttSchoolRow,
} from "@/lib/super-admin/ott-access";
import {
  buildSchoolDetailReportCsv,
  saveCsvReportFile,
  slugifyReportName,
} from "@/lib/super-admin/analytics-report-csv";
import { buildSchoolDetailReportWorkbook, workbookToArray } from "@/lib/super-admin/analytics-report-xlsx";
import { saveXlsxReportFile } from "@/lib/desktop/save-report-file";
import { fetchSchoolOttUsageDetail, fetchSchoolOttUsersUsage, fetchSchoolOttWatchLog } from "@/lib/super-admin/school-ott-analytics";
import {
  DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB,
  fetchSuperAdminSchoolOttQuota,
  resetSuperAdminSchoolOttQuota,
  type SchoolOttQuota,
} from "@/lib/ott/quota-api";
import {
  normalizeOttRestrictionsForSave,
  type OttDeliveryMode,
  type OttRestrictionsPayload,
  type VideoForAccess,
} from "@/lib/ott-restrictions";

const PLANS = ["basic", "standard", "premium", "enterprise"];
const STATUSES = [
  { value: "active", label: "Active" },
  { value: "throttled", label: "Throttled" },
  { value: "suspended", label: "Suspended" },
];
const DELIVERY_MODES: { id: OttDeliveryMode; label: string }[] = [
  { id: "download", label: "Download only" },
  { id: "stream", label: "Streaming only" },
  { id: "hybrid", label: "Hybrid" },
];
const VIEW_LIMITS = [
  { id: "1", label: "1" },
  { id: "2", label: "2" },
  { id: "3", label: "3" },
  { id: "4", label: "4" },
  { id: "5", label: "5" },
  { id: "unlimited", label: "Unlimited" },
];

function schoolLabel(s: { schoolName?: string; name?: string; email?: string }) {
  return s.schoolName || s.name || s.email || "School";
}

function schoolMatchesQuery(school: OttSchoolRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [school.schoolName, school.name, school.email, school._id]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

function switchRow(
  label: string,
  checked: boolean,
  onCheckedChange: (c: boolean) => void,
  hint?: string,
) {
  return (
    <div
      className="flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5"
      style={{ borderColor: "var(--m-border)", background: "var(--m-surface)" }}
    >
      <div className="min-w-0 flex-1">
        <span className="text-sm font-medium" style={{ color: "var(--m-text)" }}>
          {label}
        </span>
        {hint ? (
          <p className="mt-0.5 text-[11px] leading-snug" style={{ color: "var(--m-text-muted)" }}>
            {hint}
          </p>
        ) : null}
      </div>
      <Switch checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}

/** School picker + full OTT restrictions — same flow as mobile SuperAdminOttAccessManager. */
export function OttSchoolAccessPanel({
  onBack,
  onOpenCatalog,
  embedded = false,
  editorVariant = "web",
}: {
  onBack?: () => void;
  onOpenCatalog?: () => void;
  /** When true, hides back/catalog chrome (used inside desktop OTT tab or standalone shell). */
  embedded?: boolean;
  /** Desktop EXE uses theme tokens in the hide/unhide editor. */
  editorVariant?: "web" | "desktop";
}) {
  const loadGen = useRef(0);
  const [detailsReload, setDetailsReload] = useState(0);
  const [bootLoading, setBootLoading] = useState(true);
  const [schools, setSchools] = useState<Awaited<ReturnType<typeof fetchOttSchools>>>([]);
  const [schoolId, setSchoolId] = useState("");
  const [restrictions, setRestrictions] = useState<OttRestrictionsPayload | null>(null);
  const [quota, setQuota] = useState<SchoolOttQuota | null>(null);
  const [videos, setVideos] = useState<VideoForAccess[]>([]);
  const [videosMessage, setVideosMessage] = useState("");
  const [videosLoading, setVideosLoading] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  // tone comes from the outcome, not from guessing at the message text (HUI-007)
  const [msg, setMsgText] = useState("");
  const [msgIsError, setMsgIsError] = useState(false);
  const setMsg = (text: string, isError = false) => {
    setMsgText(text);
    setMsgIsError(isError);
  };
  const [saving, setSaving] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [downloadingReportXlsx, setDownloadingReportXlsx] = useState(false);
  const [schoolQuery, setSchoolQuery] = useState("");
  const isDesktop = editorVariant === "desktop";

  const [schoolsError, setSchoolsError] = useState("");
  const loadBase = useCallback(async () => {
    setBootLoading(true);
    setSchoolsError("");
    try {
      const sch = await fetchOttSchools();
      setSchools(sch);
      setSchoolId((prev) => prev || sch[0]?._id || "");
    } catch (err) {
      setSchoolsError(loadErrorMessage(err, "schools"));
    } finally {
      setBootLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    if (!schoolId) {
      setRestrictions(null);
      setQuota(null);
      setVideos([]);
      setVideosMessage("");
      return;
    }
    setRestrictions(null);
    setQuota(null);
    setVideos([]);
    setVideosMessage("");
    const gen = ++loadGen.current;
    void (async () => {
      setMsg("");
      setDetailsLoading(true);
      setVideosLoading(true);
      try {
        const [data, q, access] = await Promise.all([
          fetchSchoolOttRestrictions(schoolId),
          fetchSuperAdminSchoolOttQuota(schoolId),
          fetchSchoolOttAccessVideos(schoolId),
        ]);
        if (gen !== loadGen.current) return;
        setRestrictions(data);
        setQuota(q);
        setVideos(access.videos);
        setVideosMessage(access.message || "");
      } finally {
        if (gen === loadGen.current) {
          setDetailsLoading(false);
          setVideosLoading(false);
        }
      }
    })();
  }, [schoolId, detailsReload]);

  const schoolChips = useMemo(
    () => schools.map((s) => ({ id: s._id, label: schoolLabel(s) })),
    [schools],
  );

  const filteredSchoolChips = useMemo(() => {
    if (!isDesktop || !schoolQuery.trim()) return schoolChips;
    return schools
      .filter((s) => schoolMatchesQuery(s, schoolQuery))
      .map((s) => ({ id: s._id, label: schoolLabel(s) }));
  }, [isDesktop, schoolChips, schoolQuery, schools]);

  const selectedSchoolLabel = useMemo(
    () => schoolChips.find((s) => s.id === schoolId)?.label || "Select school",
    [schoolChips, schoolId],
  );

  const setDeliveryMode = (mode: OttDeliveryMode) => {
    setRestrictions((r) =>
      r
        ? {
            ...r,
            mode,
            downloadsEnabled: mode !== "stream",
            streamingEnabled: mode !== "download",
            features: { ...r.features, downloads: mode !== "stream" },
            delivery: {
              ...r.delivery,
              mobileDownloads: mode !== "stream",
              webStreaming: mode !== "download",
            },
          }
        : r,
    );
  };

  const save = async () => {
    if (!schoolId || !restrictions) {
      setMsg("Select a school first", true);
      return;
    }
    // 0 used to be stored but enforced as the default, negatives stayed in effect (HUI-008); backend also rejects
    if (!(Number(restrictions.limits?.schoolMonthlyDownloadGB ?? DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB) > 0)) {
      setMsg("Monthly download quota must be greater than 0 GB", true);
      return;
    }
    setSaving(true);
    const res = await saveSchoolOttRestrictions(
      schoolId,
      normalizeOttRestrictionsForSave(restrictions),
    );
    setSaving(false);
    if (res.ok) {
      if (res.data) setRestrictions(res.data);
      setMsg("GB limits & access saved");
      setQuota(await fetchSuperAdminSchoolOttQuota(schoolId));
    } else {
      setMsg(res.message || "Save failed", true);
    }
  };

  const downloadSchoolReport = async () => {
    if (!schoolId) return;
    setDownloadingReport(true);
    setMsg("");
    try {
      const [detail, usersUsage, watchLog] = await Promise.all([
        fetchSchoolOttUsageDetail(schoolId),
        fetchSchoolOttUsersUsage(schoolId),
        fetchSchoolOttWatchLog(schoolId),
      ]);
      if (!detail) {
        setMsg("Could not load school report data", true);
        return;
      }
      const csv = buildSchoolDetailReportCsv(detail, {
        users: usersUsage?.users || [],
        watchLog: watchLog?.rows || [],
      });
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.csv`;
      const res = await saveCsvReportFile(filename, csv);
      if (res.cancelled) return;
      if (!res.ok) {
        setMsg(res.message || "Could not save report", true);
        return;
      }
      setMsg(`Report saved for ${detail.schoolName}`);
    } catch {
      setMsg("Could not save report", true);
    } finally {
      setDownloadingReport(false);
    }
  };

  const downloadSchoolReportXlsx = async () => {
    if (!schoolId) return;
    setDownloadingReportXlsx(true);
    setMsg("");
    try {
      const [detail, usersUsage, watchLog] = await Promise.all([
        fetchSchoolOttUsageDetail(schoolId),
        fetchSchoolOttUsersUsage(schoolId),
        fetchSchoolOttWatchLog(schoolId),
      ]);
      if (!detail) {
        setMsg("Could not load school report data", true);
        return;
      }
      const wb = buildSchoolDetailReportWorkbook(detail, {
        users: usersUsage?.users || [],
        watchLog: watchLog?.rows || [],
      });
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.xlsx`;
      const res = await saveXlsxReportFile(filename, workbookToArray(wb));
      if (res.cancelled) return;
      if (!res.ok) {
        setMsg(res.message || "Could not save report", true);
        return;
      }
      setMsg(`Excel report saved for ${detail.schoolName}`);
    } catch {
      setMsg("Could not save report", true);
    } finally {
      setDownloadingReportXlsx(false);
    }
  };

  const confirmReset = async () => {
    if (!schoolId) return;
    if (
      !window.confirm(
        "Reset monthly quota? Clears all counted OTT downloads for this school for the current calendar month. Each user can download again within their personal GB limit.",
      )
    ) {
      return;
    }
    setResetting(true);
    const res = await resetSuperAdminSchoolOttQuota(schoolId);
    setResetting(false);
    if (res.ok) {
      setMsg(res.message || "Quota reset");
      setQuota(res.quota ?? (await fetchSuperAdminSchoolOttQuota(schoolId)));
    } else {
      setMsg(res.message || "Reset failed", true);
    }
  };

  if (bootLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm" style={{ color: "var(--m-text-muted)" }}>
        <Loader2 className="h-5 w-5 animate-spin" />
        Loading schools…
      </div>
    );
  }

  if (schoolsError) {
    return <LoadError className="my-6" message={schoolsError} onRetry={() => void loadBase()} />;
  }

  if (!schools.length) {
    return (
      <p className="py-10 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
        No schools with OTT access yet.
      </p>
    );
  }

  const mode = restrictions?.mode || "download";
  const maxViews =
    restrictions?.maxVideoViews === null || restrictions?.maxVideoViews === undefined
      ? "unlimited"
      : String(restrictions.maxVideoViews);

  return (
    <div className="space-y-4">
      {!embedded && (onBack || onOpenCatalog) ? (
        <div className="flex flex-wrap gap-2">
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-semibold"
              style={{ borderColor: "var(--m-border)", color: "var(--m-text)" }}
            >
              ← Back
            </button>
          ) : null}
          {onOpenCatalog ? (
            <button
              type="button"
              onClick={onOpenCatalog}
              className="inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-sm font-semibold"
              style={{ borderColor: "var(--m-border)", color: "var(--m-accent)" }}
            >
              OTT catalog
            </button>
          ) : null}
        </div>
      ) : null}

      {msg ? (
        <p
          className="rounded-xl px-3 py-2 text-sm"
          style={{
            background:
              msgIsError
                ? "rgba(192,57,43,0.1)"
                : "rgba(30,123,82,0.12)",
            color:
              msgIsError
                ? "#C0392B"
                : "#1E7B52",
          }}
        >
          {msg}
        </p>
      ) : null}

      <div>
        <SaSectionTitle>
          School
          {isDesktop && schoolQuery.trim()
            ? ` (${filteredSchoolChips.length} of ${schools.length})`
            : isDesktop
              ? ` (${schools.length})`
              : ""}
        </SaSectionTitle>
        {isDesktop ? (
          <div className="relative mb-2">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--m-text-muted)" }}
            />
            <input
              value={schoolQuery}
              onChange={(e) => setSchoolQuery(e.target.value)}
              placeholder="Search schools by name or email"
              className="w-full rounded-2xl border py-3 pl-9 pr-10 text-sm outline-none"
              style={{
                background: "var(--m-surface)",
                borderColor: "var(--m-border)",
                color: "var(--m-text)",
              }}
              aria-label="Search schools"
            />
            {schoolQuery ? (
              <button
                type="button"
                onClick={() => setSchoolQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2"
                aria-label="Clear search"
              >
                <X className="h-4 w-4" style={{ color: "var(--m-text-muted)" }} />
              </button>
            ) : null}
          </div>
        ) : null}
        <Select value={schoolId} onValueChange={setSchoolId}>
          <SelectTrigger
            className="w-full rounded-xl border"
            style={{
              background: "var(--m-surface)",
              borderColor: "var(--m-border)",
              color: "var(--m-text)",
            }}
          >
            <SelectValue placeholder="Select school">{selectedSchoolLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {filteredSchoolChips.length ? (
              filteredSchoolChips.map((school) => (
                <SelectItem key={school.id} value={school.id}>
                  {school.label}
                </SelectItem>
              ))
            ) : (
              <div
                className="px-3 py-6 text-center text-sm"
                style={{ color: "var(--m-text-muted)" }}
              >
                No schools match your search.
              </div>
            )}
          </SelectContent>
        </Select>
      </div>

      {detailsLoading ? (
        <div className="flex items-center gap-2 py-12 text-sm" style={{ color: "var(--m-text-muted)" }}>
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading OTT restrictions for this school…
        </div>
      ) : restrictions && schoolId ? (
        <>
          {editorVariant === "desktop" ? (
            <div
              className="rounded-xl border px-3 py-2.5 text-xs leading-relaxed"
              style={{
                borderColor: "var(--m-border)",
                background: "var(--m-accent-muted)",
                color: "var(--m-text-secondary)",
              }}
            >
              Same controls as the mobile super admin app: plan, delivery mode (download / stream /
              hybrid), screen protection, per-user GB quota, and hide rules per school.
            </div>
          ) : null}

          <OttMonthlyQuotaCard
            quota={quota}
            variant="super-admin"
            onReset={() => void confirmReset()}
            resetting={resetting}
          />

          <div className="mb-1 text-[11px] font-bold" style={{ color: "var(--m-text-muted)" }}>
            Plan
          </div>
          <SaChipRow
            items={PLANS.map((p) => ({ id: p, label: p }))}
            selected={restrictions.plan || "basic"}
            onSelect={(plan) => setRestrictions((r) => (r ? { ...r, plan } : r))}
          />

          <div className="mb-1 text-[11px] font-bold" style={{ color: "var(--m-text-muted)" }}>
            Status
          </div>
          <SaChipRow
            items={STATUSES.map((s) => ({ id: s.value, label: s.label }))}
            selected={restrictions.status || "active"}
            onSelect={(status) => setRestrictions((r) => (r ? { ...r, status } : r))}
          />

          {switchRow(
            "Downloads enabled",
            !!restrictions.features?.downloads,
            (downloads) =>
              setRestrictions((r) =>
                r ? { ...r, features: { ...r.features, downloads }, downloadsEnabled: downloads } : r,
              ),
          )}

          {switchRow(
            "HD streaming (legacy)",
            !!restrictions.features?.hdStreaming,
            (hdStreaming) =>
              setRestrictions((r) =>
                r ? { ...r, features: { ...r.features, hdStreaming } } : r,
              ),
          )}

          {switchRow(
            "Screen protection",
            restrictions.features?.screenProtection !== false,
            (screenProtection) =>
              setRestrictions((r) =>
                r
                  ? {
                      ...r,
                      features: { ...r.features, screenProtection },
                      screenProtectionEnabled: screenProtection,
                    }
                  : r,
              ),
            "Mobile only. ON: blocks screenshots/recording on phone (Cast hidden). OFF: allows Cast / Smart View. Does not affect EXE.",
          )}

          <SaSectionTitle>OTT delivery mode</SaSectionTitle>
          <SaChipRow
            items={DELIVERY_MODES}
            selected={mode}
            onSelect={(id) => setDeliveryMode(id as OttDeliveryMode)}
          />

          {mode === "stream" || mode === "hybrid" ? (
            <>
              <div className="mb-1 text-[11px] font-bold" style={{ color: "var(--m-text-muted)" }}>
                Streaming view limit (per video)
              </div>
              <SaChipRow
                items={VIEW_LIMITS}
                selected={maxViews}
                onSelect={(v) =>
                  setRestrictions((r) =>
                    r ? { ...r, maxVideoViews: v === "unlimited" ? null : Number(v) } : r,
                  )
                }
              />
            </>
          ) : null}

          <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
            Hide/unhide only shows videos for this school&apos;s licensed products and classes.
          </p>

          {videosLoading ? (
            <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
              Loading licensed OTT videos…
            </p>
          ) : videosMessage && !videos.length ? (
            <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
              {videosMessage}
            </p>
          ) : null}

          <SaField
            label={`Per-user monthly download quota (GB) — default ${DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB}`}
            value={String(
              restrictions.limits?.schoolMonthlyDownloadGB ?? DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB,
            )}
            onChange={(t) => {
              const v = Number(t);
              setRestrictions((r) =>
                r
                  ? {
                      ...r,
                      limits: {
                        ...r.limits,
                        schoolMonthlyDownloadGB: Number.isFinite(v)
                          ? v
                          : DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB,
                      },
                    }
                  : r,
              );
            }}
          />

          <OttSchoolAccessEditor
            restrictions={restrictions}
            videos={videos}
            onChange={setRestrictions}
            variant={editorVariant}
          />

          {editorVariant === "desktop" ? (
            <>
              <SaButton
                label={downloadingReport ? "Preparing report…" : "Download school report (CSV)"}
                onClick={() => void downloadSchoolReport()}
                loading={downloadingReport}
                variant="outline"
              />
              <SaButton
                label={downloadingReportXlsx ? "Preparing report…" : "Download school report (Excel)"}
                onClick={() => void downloadSchoolReportXlsx()}
                loading={downloadingReportXlsx}
                variant="outline"
              />
            </>
          ) : null}

          <SaButton
            label={saving ? "Saving…" : "Save GB limits & access"}
            onClick={() => void save()}
            loading={saving}
          />
        </>
      ) : schoolId ? (
        // APX-01: same error contract as the rest of the app (role=alert + Retry)
        <LoadError
          message="Could not load restrictions for this school."
          onRetry={() => setDetailsReload((k) => k + 1)}
        />
      ) : null}
    </div>
  );
}

export default OttSchoolAccessPanel;
