import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Download,
  FileSpreadsheet,
  Gauge,
  LayoutGrid,
  Search,
  Users,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  fetchModuleUsageSchools,
  fetchModuleUsageSummary,
  fetchModuleUsageUserDetail,
  fetchModuleUsageUsers,
  isAbortLike,
  moduleUsageRowsForDisplay,
  modulePlatformDurations,
  rangeForPreset,
  type ModuleUsageDatePreset,
  type ModuleUsageFilters,
  type ModuleUsageRoleFilter,
  type ModuleUsageSchoolOption,
  type ModuleUsageSummary,
  type ModuleUsageUserDetail,
  type ModuleUsageUserRow,
} from "@/lib/super-admin/module-usage";
import {
  buildModuleUsageCsv,
  buildModuleUsageWorkbook,
  moduleUsageReportFilename,
} from "@/lib/super-admin/module-usage-report-export";
import { workbookToArray } from "@/lib/super-admin/analytics-report-xlsx";
import { saveReportFile, saveXlsxReportFile } from "@/lib/desktop/save-report-file";
import { SaButton, SaFilterDropdown, SaPanel, SaStatCard } from "./ui";

const DATE_PRESETS: { id: ModuleUsageDatePreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];

const ROLE_OPTIONS = [
  { value: "all", label: "All roles" },
  { value: "student", label: "Students" },
  { value: "teacher", label: "Teachers" },
  { value: "admin", label: "School admins" },
];

function ModuleBar({ percent }: { percent: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full" style={{ background: "var(--m-border)" }}>
      <div
        className="h-full rounded-full"
        style={{ width: `${Math.max(2, Math.min(100, percent))}%`, background: "#0F8A5F" }}
      />
    </div>
  );
}

function formatWhen(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString();
}

/**
 * Module Usage — mobile / desktop-EXE presentation of the same
 * server-authoritative active-time report as the web Analytics tab.
 */
export function SuperAdminModuleUsageMobile() {
  const { toast } = useToast();

  const [preset, setPreset] = useState<ModuleUsageDatePreset>("today");
  const [range, setRange] = useState(() => rangeForPreset("today"));
  const [schoolId, setSchoolId] = useState("all");
  const [role, setRole] = useState<ModuleUsageRoleFilter>("all");
  const [moduleId, setModuleId] = useState("all");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");

  const [schools, setSchools] = useState<ModuleUsageSchoolOption[]>([]);
  const [summary, setSummary] = useState<ModuleUsageSummary | null>(null);
  const [users, setUsers] = useState<ModuleUsageUserRow[]>([]);
  const [detail, setDetail] = useState<ModuleUsageUserDetail | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"csv" | "xlsx" | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const filters = useMemo<ModuleUsageFilters>(
    () => ({ from: range.from, to: range.to, schoolId, role, moduleId, search }),
    [range.from, range.to, schoolId, role, moduleId, search],
  );

  const moduleRows = useMemo(() => moduleUsageRowsForDisplay(summary, moduleId), [summary, moduleId]);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const [summaryData, usersData] = await Promise.all([
        fetchModuleUsageSummary(filters, controller.signal),
        fetchModuleUsageUsers(filters, 60, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setSummary(summaryData);
      setUsers(usersData.users);
    } catch (err) {
      if (isAbortLike(err, controller.signal)) return;
      setError(err instanceof Error ? err.message : "Could not load module usage");
      setSummary(null);
      setUsers([]);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    void load();
    return () => abortRef.current?.abort();
  }, [load]);

  useEffect(() => {
    let cancelled = false;
    fetchModuleUsageSchools()
      .then((rows) => {
        if (!cancelled) setSchools(rows);
      })
      .catch(() => {
        /* filter stays on "All schools" */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => setSearch(searchDraft.trim()), 400);
    return () => window.clearTimeout(id);
  }, [searchDraft]);

  const exportReport = async (kind: "csv" | "xlsx") => {
    if (!summary) return;
    setExporting(kind);
    try {
      const result =
        kind === "csv"
          ? await saveReportFile(
              moduleUsageReportFilename(summary.from, summary.to, "csv"),
              buildModuleUsageCsv(summary, users),
            )
          : await saveXlsxReportFile(
              moduleUsageReportFilename(summary.from, summary.to, "xlsx"),
              workbookToArray(buildModuleUsageWorkbook(summary, users)),
            );
      if (result.cancelled) return;
      if (!result.ok) throw new Error(result.message || "Could not save the report");
      toast({ title: "Export ready", description: "Module usage report saved." });
    } catch (err) {
      toast({
        title: "Export failed",
        description: err instanceof Error ? err.message : "Could not export module usage",
        variant: "destructive",
      });
    } finally {
      setExporting(null);
    }
  };

  if (detail) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setDetail(null)}
          className="mb-3 inline-flex items-center gap-1.5 text-sm font-bold"
          style={{ color: "var(--m-text-muted)" }}
        >
          <ArrowLeft className="h-4 w-4" />
          Back to module usage
        </button>

        <SaPanel
          title={detail.user?.fullName || "User"}
          subtitle={`${detail.user?.userRole || ""} · ${detail.user?.schoolName || "—"}`}
        >
          <div className="grid grid-cols-2 gap-3">
            <SaStatCard
              label="Active time"
              value={detail.formattedDuration}
              icon={Clock}
              accent="emerald"
              valueSingleLine
            />
            <SaStatCard
              label="Most used"
              value={detail.mostUsedModule?.moduleName || "—"}
              hint={detail.mostUsedModule?.formattedDuration}
              icon={LayoutGrid}
              accent="gold"
              valueSingleLine
            />
          </div>
        </SaPanel>

        <SaPanel title="By module" subtitle={`${detail.from} → ${detail.to}`}>
          <div className="space-y-3">
            {detail.modules.map((m) => (
              <div key={m.moduleId} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-bold" style={{ color: "var(--m-text)" }}>
                    {m.moduleName}
                  </span>
                  <span className="font-extrabold" style={{ color: "#0F8A5F" }}>
                    {m.formattedDuration}
                  </span>
                </div>
                <ModuleBar percent={m.percentageOfTrackedTime} />
                  <p className="text-xs text-slate-500">{modulePlatformDurations(m)}</p>
              </div>
            ))}
            {!detail.modules.length ? (
              <p className="py-4 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                No tracked time in this range.
              </p>
            ) : null}
          </div>
        </SaPanel>

        <SaPanel title="Sessions" subtitle="Individual tracked visits">
          <div className="space-y-2">
            {detail.sessions.map((s) => (
              <div
                key={s.sessionId}
                className="rounded-xl border p-3"
                style={{ borderColor: "var(--m-border)" }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold" style={{ color: "var(--m-text)" }}>
                    {s.moduleName}
                  </span>
                  <span className="font-extrabold" style={{ color: "#0F8A5F" }}>
                    {s.formattedDuration}
                  </span>
                </div>
                <p className="mt-1 text-xs" style={{ color: "var(--m-text-muted)" }}>
                  {formatWhen(s.startedAt)} → {formatWhen(s.endedAt)} · {s.status}
                  {s.endReason ? ` · ${s.endReason}` : ""}
                </p>
              </div>
            ))}
            {!detail.sessions.length ? (
              <p className="py-4 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                No sessions recorded.
              </p>
            ) : null}
          </div>
        </SaPanel>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-3 flex gap-1 rounded-2xl border p-1" style={{ borderColor: "var(--m-border)" }}>
        {DATE_PRESETS.map((option) => {
          const active = preset === option.id;
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => {
                setPreset(option.id);
                setRange(rangeForPreset(option.id));
              }}
              className="flex-1 rounded-xl px-3 py-2 text-sm font-bold transition-colors"
              style={{
                background: active ? "rgba(26,53,87,0.12)" : "transparent",
                color: active ? "#1A3557" : "var(--m-text-muted)",
              }}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <SaFilterDropdown
        label="School"
        value={schoolId}
        onChange={setSchoolId}
        options={[
          { value: "all", label: "All schools" },
          ...schools.map((s) => ({ value: s.schoolId, label: s.name || s.schoolCode })),
        ]}
      />
      <SaFilterDropdown
        label="Role"
        value={role}
        onChange={(value) => setRole(value as ModuleUsageRoleFilter)}
        options={ROLE_OPTIONS}
      />
      <SaFilterDropdown
        label="Module"
        value={moduleId}
        onChange={setModuleId}
        options={[
          { value: "all", label: "All modules" },
          ...(summary?.availableModules || []).map((m) => ({
            value: m.moduleId,
            label: m.moduleName,
          })),
        ]}
      />

      <div className="relative mb-4">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
          style={{ color: "var(--m-text-muted)" }}
        />
        <input
          value={searchDraft}
          onChange={(e) => setSearchDraft(e.target.value)}
          placeholder="Search user or school"
          className="vd-field-input w-full pl-9"
        />
      </div>

      {error ? (
        <SaPanel title="Could not load module usage" subtitle={error}>
          <SaButton label="Retry" onClick={() => void load()} variant="primary" />
        </SaPanel>
      ) : loading && !summary ? (
        <p className="py-12 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading module usage…
        </p>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3">
            <SaStatCard
              label="Total tracked time"
              value={summary?.formattedDuration || "0s"}
              hint={`${summary?.from || ""} → ${summary?.to || ""}`}
              icon={Clock}
              accent="emerald"
              valueSingleLine
            />
            <SaStatCard
              label="Active users"
              value={(summary?.activeUsers || 0).toLocaleString()}
              hint="Users with tracked time"
              icon={Users}
              accent="sky"
              valueSingleLine
            />
            <SaStatCard
              label="Avg per active user"
              value={summary?.avgFormattedDurationPerActiveUser || "0s"}
              icon={Gauge}
              accent="navy"
              valueSingleLine
            />
            <SaStatCard
              label="Most used module"
              value={summary?.mostUsedModule?.moduleName || "—"}
              hint={summary?.mostUsedModule?.formattedDuration}
              icon={LayoutGrid}
              accent="gold"
              valueSingleLine
            />
          </div>

          <SaPanel title="Time by module" subtitle={`Active time only · ${summary?.timezone || "Asia/Kolkata"}`}>
            <div className="space-y-3">
              {(moduleRows).map((m) => (
                <div key={m.moduleId} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-bold" style={{ color: "var(--m-text)" }}>
                      {m.moduleName}
                    </span>
                    <span className="font-extrabold" style={{ color: "#0F8A5F" }}>
                      {m.formattedDuration}
                    </span>
                  </div>
                  <ModuleBar percent={m.percentageOfTrackedTime} />
                  <p className="text-xs text-slate-500">{modulePlatformDurations(m)}</p>
                  <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                    {m.activeUsers} users · {m.sessionCount} sessions
                  </p>
                </div>
              ))}
              {!moduleRows.length ? (
                <p className="py-6 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                  No active time recorded for these filters.
                </p>
              ) : null}
            </div>
          </SaPanel>

          <SaPanel title="Users" subtitle="Tap for per-module split and sessions">
            <div className="space-y-2">
              {users.map((u) => (
                <button
                  key={u.userId}
                  type="button"
                  onClick={() => {
                    void fetchModuleUsageUserDetail(u.userId, filters)
                      .then(setDetail)
                      .catch((err) =>
                        toast({
                          title: "Error",
                          description:
                            err instanceof Error ? err.message : "Could not load user sessions",
                          variant: "destructive",
                        }),
                      );
                  }}
                  className="flex w-full items-center justify-between rounded-xl border p-3 text-left"
                  style={{ borderColor: "var(--m-border)" }}
                >
                  <div className="min-w-0">
                    <p className="truncate font-bold" style={{ color: "var(--m-text)" }}>
                      {u.fullName || u.username}
                    </p>
                    <p className="truncate text-xs" style={{ color: "var(--m-text-muted)" }}>
                      {u.userRole} · {u.schoolName || "—"} · {u.mostUsedModule?.moduleName || "—"}
                    </p>
                    <p className="truncate text-xs" style={{ color: "var(--m-text-muted)" }}>
                      {modulePlatformDurations(u)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="font-extrabold" style={{ color: "#0F8A5F" }}>
                      {u.formattedDuration}
                    </span>
                    <ChevronRight className="h-4 w-4" style={{ color: "var(--m-text-muted)" }} />
                  </div>
                </button>
              ))}
              {!users.length ? (
                <p className="py-6 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                  No users matched these filters.
                </p>
              ) : null}
            </div>
          </SaPanel>

          <div className="mb-6 grid grid-cols-2 gap-3">
            <SaButton
              label={exporting === "csv" ? "Exporting…" : "Export CSV"}
              onClick={() => void exportReport("csv")}
              variant="outline"
              disabled={!summary || exporting !== null}
            />
            <SaButton
              label={exporting === "xlsx" ? "Exporting…" : "Export XLSX"}
              onClick={() => void exportReport("xlsx")}
              variant="outline"
              disabled={!summary || exporting !== null}
            />
          </div>
        </>
      )}
    </div>
  );
}

export default SuperAdminModuleUsageMobile;
