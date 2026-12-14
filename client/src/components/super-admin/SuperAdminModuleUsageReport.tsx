import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  Clock,
  Download,
  FileSpreadsheet,
  Gauge,
  LayoutGrid,
  RefreshCw,
  Search,
  Timer,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import {
  SuperAdminEmptyState,
  SuperAdminInnerCard,
  SuperAdminInnerPage,
  SuperAdminStatCard,
  SuperAdminToolbar,
} from "@/components/super-admin/premium";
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
import { saveReportFile, saveXlsxReportFile } from "@/lib/desktop/save-report-file";
import { workbookToArray } from "@/lib/super-admin/analytics-report-xlsx";

const DATE_PRESETS: { id: ModuleUsageDatePreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "This Week" },
  { id: "month", label: "This Month" },
  { id: "custom", label: "Custom" },
];

const ROLE_OPTIONS: { id: ModuleUsageRoleFilter; label: string }[] = [
  { id: "all", label: "All roles" },
  { id: "student", label: "Students" },
  { id: "teacher", label: "Teachers" },
  { id: "admin", label: "School admins" },
];

function ModuleBar({ percent }: { percent: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div
        className="h-full rounded-full bg-[var(--brand-emerald)] transition-all"
        style={{ width: `${Math.max(2, Math.min(100, percent))}%` }}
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
 * Module Usage — how much active time each user actually spent in each LMS
 * module. Reads the server-authoritative daily aggregates; nothing here is
 * derived from client timers.
 */
export default function SuperAdminModuleUsageReport() {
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
  const [detailLoading, setDetailLoading] = useState(false);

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
        fetchModuleUsageUsers(filters, 100, controller.signal),
      ]);
      if (controller.signal.aborted) return;
      setSummary(summaryData);
      setUsers(usersData.users);
    } catch (err) {
      if (isAbortLike(err, controller.signal)) return;
      const message = err instanceof Error ? err.message : "Could not load module usage";
      setError(message);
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
        /* school filter simply stays as "All schools" */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounce the user search so typing does not fire a request per keystroke.
  useEffect(() => {
    const id = window.setTimeout(() => setSearch(searchDraft.trim()), 400);
    return () => window.clearTimeout(id);
  }, [searchDraft]);

  const applyPreset = (next: ModuleUsageDatePreset) => {
    setPreset(next);
    if (next !== "custom") setRange(rangeForPreset(next));
  };

  const openUser = async (userId: string) => {
    setDetailLoading(true);
    try {
      const data = await fetchModuleUsageUserDetail(userId, filters);
      setDetail(data);
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not load user sessions",
        variant: "destructive",
      });
    } finally {
      setDetailLoading(false);
    }
  };

  const exportReport = async (kind: "csv" | "xlsx") => {
    if (!summary) return;
    setExporting(kind);
    try {
      if (kind === "csv") {
        const csv = buildModuleUsageCsv(summary, users);
        const result = await saveReportFile(
          moduleUsageReportFilename(summary.from, summary.to, "csv"),
          csv,
        );
        if (result.cancelled) return;
        if (!result.ok) throw new Error(result.message || "Could not save the CSV");
      } else {
        const wb = buildModuleUsageWorkbook(summary, users);
        const result = await saveXlsxReportFile(
          moduleUsageReportFilename(summary.from, summary.to, "xlsx"),
          workbookToArray(wb),
        );
        if (result.cancelled) return;
        if (!result.ok) throw new Error(result.message || "Could not save the workbook");
      }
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

  const moduleOptions = summary?.availableModules || [];

  const toolbar = (
    <SuperAdminToolbar>
      <div className="flex flex-wrap items-center gap-2">
        {DATE_PRESETS.map((option) => (
          <Button
            key={option.id}
            type="button"
            size="sm"
            variant={preset === option.id ? "default" : "outline"}
            className="rounded-xl"
            onClick={() => applyPreset(option.id)}
          >
            {option.label}
          </Button>
        ))}
        {preset === "custom" ? (
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={range.from}
              max={range.to}
              onChange={(e) => setRange((r) => ({ ...r, from: e.target.value || r.from }))}
              className="h-9 w-[150px] rounded-xl"
              aria-label="From date"
            />
            <span className="text-sm text-slate-400">→</span>
            <Input
              type="date"
              value={range.to}
              min={range.from}
              onChange={(e) => setRange((r) => ({ ...r, to: e.target.value || r.to }))}
              className="h-9 w-[150px] rounded-xl"
              aria-label="To date"
            />
          </div>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={schoolId} onValueChange={setSchoolId}>
          <SelectTrigger className="h-9 w-[190px] rounded-xl">
            <SelectValue placeholder="All schools" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All schools</SelectItem>
            {schools.map((school) => (
              <SelectItem key={school.schoolId} value={school.schoolId}>
                {school.name || school.schoolCode}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={role} onValueChange={(value) => setRole(value as ModuleUsageRoleFilter)}>
          <SelectTrigger className="h-9 w-[150px] rounded-xl">
            <SelectValue placeholder="All roles" />
          </SelectTrigger>
          <SelectContent>
            {ROLE_OPTIONS.map((option) => (
              <SelectItem key={option.id} value={option.id}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={moduleId} onValueChange={setModuleId}>
          <SelectTrigger className="h-9 w-[170px] rounded-xl">
            <SelectValue placeholder="All modules" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All modules</SelectItem>
            {moduleOptions.map((option) => (
              <SelectItem key={option.moduleId} value={option.moduleId}>
                {option.moduleName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Search user or school"
            className="h-9 w-[220px] rounded-xl pl-9"
          />
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-xl"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-xl"
          onClick={() => void exportReport("csv")}
          disabled={!summary || exporting !== null}
        >
          <Download className="mr-2 h-4 w-4" />
          {exporting === "csv" ? "Exporting…" : "CSV"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-xl"
          onClick={() => void exportReport("xlsx")}
          disabled={!summary || exporting !== null}
        >
          <FileSpreadsheet className="mr-2 h-4 w-4" />
          {exporting === "xlsx" ? "Exporting…" : "XLSX"}
        </Button>
      </div>
    </SuperAdminToolbar>
  );

  if (detail) {
    return (
      <SuperAdminInnerPage>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit rounded-xl"
          onClick={() => setDetail(null)}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to module usage
        </Button>

        <SuperAdminInnerCard
          title={detail.user?.fullName || "User"}
          description={`${detail.user?.userRole || ""} · ${detail.user?.schoolName || "—"} · ${detail.from} → ${detail.to} (${detail.timezone})`}
        >
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <SuperAdminStatCard
              label="Total active time"
              value={detail.formattedDuration}
              icon={Clock}
              accent="emerald"
            />
            <SuperAdminStatCard
              label="Most used module"
              value={detail.mostUsedModule?.moduleName || "—"}
              icon={LayoutGrid}
              accent="gold"
              hint={detail.mostUsedModule?.formattedDuration}
            />
            <SuperAdminStatCard
              label="Sessions"
              value={detail.sessions.length}
              icon={Timer}
              accent="sky"
            />
          </div>
        </SuperAdminInnerCard>

        <SuperAdminInnerCard title="By module" description="Active time in the selected range">
          <div className="space-y-3">
            {detail.modules.map((m) => (
              <div key={m.moduleId} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-900">{m.moduleName}</span>
                  <span className="font-bold text-[var(--brand-emerald-strong)]">{m.formattedDuration}</span>
                </div>
                <ModuleBar percent={m.percentageOfTrackedTime} />
                  <p className="text-xs text-slate-500">{modulePlatformDurations(m)}</p>
              </div>
            ))}
            {!detail.modules.length ? (
              <p className="py-6 text-center text-sm text-slate-500">No tracked time in this range.</p>
            ) : null}
          </div>
        </SuperAdminInnerCard>

        <SuperAdminInnerCard
          title="Sessions"
          description="Individual tracked visits — only bounded heartbeat time is credited"
        >
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Module</TableHead>
                  <TableHead>Day</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead>Ended</TableHead>
                  <TableHead className="text-right">Active</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.sessions.map((s) => (
                  <TableRow key={s.sessionId}>
                    <TableCell className="font-medium text-slate-900">{s.moduleName}</TableCell>
                    <TableCell className="text-slate-600">{s.dayKey}</TableCell>
                    <TableCell className="text-slate-600">{formatWhen(s.startedAt)}</TableCell>
                    <TableCell className="text-slate-600">{formatWhen(s.endedAt)}</TableCell>
                    <TableCell className="text-right font-semibold">{s.formattedDuration}</TableCell>
                    <TableCell>
                      <Badge variant="outline" className="rounded-lg text-xs">
                        {s.status}
                        {s.endReason ? ` · ${s.endReason}` : ""}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {!detail.sessions.length ? (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-sm text-slate-500">
                      No sessions recorded in this range.
                    </TableCell>
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </div>
        </SuperAdminInnerCard>
      </SuperAdminInnerPage>
    );
  }

  return (
    <SuperAdminInnerPage toolbar={toolbar}>
      {error ? (
        <SuperAdminEmptyState
          icon={AlertTriangle}
          title="Could not load module usage"
          description={error}
          action={
            <Button type="button" className="rounded-xl" onClick={() => void load()}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Retry
            </Button>
          }
        />
      ) : loading && !summary ? (
        <SuperAdminEmptyState
          icon={Clock}
          title="Loading module usage"
          description="Aggregating active time across modules…"
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            <SuperAdminStatCard
              label="Total tracked time"
              value={summary?.formattedDuration || "0s"}
              icon={Clock}
              accent="emerald"
              hint={`${summary?.from || ""} → ${summary?.to || ""}`}
            />
            <SuperAdminStatCard
              label="Active users"
              value={(summary?.activeUsers || 0).toLocaleString()}
              icon={Users}
              accent="sky"
              hint="Users with tracked time"
            />
            <SuperAdminStatCard
              label="Avg per active user"
              value={summary?.avgFormattedDurationPerActiveUser || "0s"}
              icon={Gauge}
              accent="navy"
            />
            <SuperAdminStatCard
              label="Most used module"
              value={summary?.mostUsedModule?.moduleName || "—"}
              icon={LayoutGrid}
              accent="gold"
              hint={summary?.mostUsedModule?.formattedDuration}
            />
          </div>

          <SuperAdminInnerCard
            title="Time by module"
            description={`Active time only — idle, hidden and unfocused time is not counted (${summary?.timezone || "Asia/Kolkata"})`}
          >
            <div className="space-y-4">
              {moduleRows.map((m) => (
                <div key={m.moduleId} className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{m.moduleName}</span>
                    <div className="flex items-center gap-3 text-sm">
                      <span className="text-slate-500">{m.activeUsers} users</span>
                      <span className="text-slate-500">{m.sessionCount} sessions</span>
                      <span className="min-w-[72px] text-right text-base font-bold text-[var(--brand-emerald-strong)]">
                        {m.formattedDuration}
                      </span>
                    </div>
                  </div>
                  <ModuleBar percent={m.percentageOfTrackedTime} />
                  <p className="text-xs text-slate-500">{modulePlatformDurations(m)}</p>
                </div>
              ))}
              {!moduleRows.length ? (
                <SuperAdminEmptyState
                  icon={LayoutGrid}
                  title="No module usage yet"
                  description="No active time was recorded for the selected filters and date range."
                />
              ) : null}
            </div>
          </SuperAdminInnerCard>

          <SuperAdminInnerCard
            title="Users"
            description="Tap a user to see their per-module split and individual sessions"
          >
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>School</TableHead>
                    <TableHead>Most used module</TableHead>
                    <TableHead className="text-right">Sessions</TableHead>
                    <TableHead className="text-right">Active time</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => (
                    <TableRow
                      key={u.userId}
                      role="button"
                      tabIndex={0}
                      className="cursor-pointer"
                      onClick={() => void openUser(u.userId)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          void openUser(u.userId);
                        }
                      }}
                    >
                      <TableCell>
                        <p className="font-semibold text-slate-900">{u.fullName || u.username}</p>
                        <p className="text-xs text-slate-500">{u.email || u.username}</p>
                      </TableCell>
                      <TableCell className="text-slate-600">{u.userRole}</TableCell>
                      <TableCell className="text-slate-600">{u.schoolName || "—"}</TableCell>
                      <TableCell className="text-slate-600">
                        {u.mostUsedModule?.moduleName || "—"}
                      </TableCell>
                      <TableCell className="text-right text-slate-600">{u.sessionCount}</TableCell>
                      <TableCell className="text-right font-bold text-[var(--brand-emerald-strong)]">
                        {u.formattedDuration}
                      </TableCell>
                    </TableRow>
                  ))}
                  {!users.length ? (
                    <TableRow>
                      <TableCell colSpan={6} className="py-8 text-center text-sm text-slate-500">
                        No users matched these filters.
                      </TableCell>
                    </TableRow>
                  ) : null}
                </TableBody>
              </Table>
            </div>
            {detailLoading ? (
              <p className="pt-3 text-sm text-slate-500">Loading sessions…</p>
            ) : null}
          </SuperAdminInnerCard>
        </>
      )}
    </SuperAdminInnerPage>
  );
}
