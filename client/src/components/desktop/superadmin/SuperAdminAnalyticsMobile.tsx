import { LoadError } from "@/components/LoadError";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Archive,
  CalendarDays,
  ChevronRight,
  CloudDownload,
  Clock,
  Download,
  FileSpreadsheet,
  Loader2,
  PlayCircle,
  RotateCcw,
  Search,
  Users,
} from "lucide-react";
import {
  buildInactiveUsersCsv,
  buildSchoolDetailReportCsv,
  buildSchoolsBreakdownCsv,
  saveCsvReportFile,
  slugifyReportName,
} from "@/lib/super-admin/analytics-report-csv";
import {
  buildSchoolDetailReportWorkbook,
  buildSchoolsBreakdownWorkbook,
  workbookToArray,
} from "@/lib/super-admin/analytics-report-xlsx";
import { saveXlsxReportFile } from "@/lib/desktop/save-report-file";
import {
  fetchDailyLoginReport,
  fetchInactiveOttUsers,
  fetchSchoolOttUsageDetail,
  fetchSchoolOttWatchLog,
  fetchSchoolsOttUsageAnalytics,
  formatDataSize,
  formatMonthKey,
  formatWatch,
  currentOttMonthKey,
  resetSchoolOttQuota,
  todayLoginReportDate,
  type DailyLoginReport,
  type DailyLoginRow,
  type InactiveOttUserRow,
  type InactiveOttUsersReport,
  type SchoolOttUsageDetail,
  type SchoolOttUsageRow,
  type SchoolOttUserUsageRow,
  type SchoolOttWatchLogRow,
  type SchoolsOttUsageAnalytics,
} from "@/lib/super-admin/school-ott-analytics";
import { useToast } from "@/hooks/use-toast";
import { SaPageHeader, SaStatCard, SuperAdminBackBar } from "./ui";
import { SuperAdminModuleUsageMobile } from "./SuperAdminModuleUsageMobile";
import { AbacusUsageReportPanel } from "./AbacusUsageReportPanel";
import { OttUserDetailDialog } from "@/components/super-admin/OttUserDetailDialog";

type ReportTab = "schools" | "inactive" | "module-usage" | "logins" | "abacus";
type InactiveThreshold = 7 | 15;

function SchoolUsageCard({
  row,
  rank,
  maxMonthBytes,
  onPress,
  onDownload,
  downloading,
  onDownloadXlsx,
  downloadingXlsx,
}: {
  row: SchoolOttUsageRow;
  rank: number;
  maxMonthBytes: number;
  onPress: () => void;
  onDownload: () => void;
  downloading?: boolean;
  onDownloadXlsx: () => void;
  downloadingXlsx?: boolean;
}) {
  const share = maxMonthBytes > 0 ? Math.min(1, row.monthBytes / maxMonthBytes) : 0;
  const hasActivity = row.monthBytes > 0 || row.totalStreams > 0 || row.totalDownloads > 0;

  return (
    <div
      className="mb-3 w-full rounded-2xl border"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      <button
        type="button"
        onClick={onPress}
        className="w-full p-4 text-left transition-transform hover:-translate-y-0.5"
      >
        <div className="mb-3.5 flex items-start gap-3">
          <div
            className="flex h-8 w-8 items-center justify-center rounded-lg text-xs font-extrabold"
            style={{ background: "rgba(26,53,87,0.1)", color: "#1A3557" }}
          >
            #{rank}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-base font-extrabold leading-snug" style={{ color: "var(--m-text)" }}>
              {row.schoolName}
            </div>
            <div className="text-sm" style={{ color: "var(--m-text-muted)" }}>
              {hasActivity ? "Active this month" : "No activity this month"}
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--m-text-muted)" }} />
        </div>

        <div
          className="mb-3.5 h-1.5 overflow-hidden rounded-full"
          style={{ background: "rgba(26,53,87,0.08)" }}
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${Math.max(share * 100, share > 0 ? 4 : 0)}%`,
              background: "linear-gradient(90deg, #1A3557, #254A73)",
            }}
          />
        </div>

        <div className="flex items-start">
          <Metric label="Downloaded" value={formatDataSize(row.monthBytes)} sub={`${row.monthDownloads} this month`} />
          <Divider />
          <Metric label="Streamed" value={(row.videosStreamed ?? row.totalStreams).toLocaleString()} sub={row.streamHistoryIncomplete ? "recorded videos · partial history" : "videos in report month"} />
          <Divider />
          <Metric
            label="MAU / WAU / DAU"
            value={`${row.mau ?? 0} / ${row.wau ?? 0} / ${row.dau ?? 0}`}
            sub={`${row.daysActiveOver10Min ?? 0} active days`}
          />
        </div>
      </button>

      <div
        className="flex items-center gap-1.5 border-t px-4 py-3"
        style={{ borderColor: "var(--m-border)" }}
      >
        <CloudDownload className="h-3.5 w-3.5" style={{ color: "var(--m-text-muted)" }} />
        <span className="flex-1 truncate text-sm leading-snug" style={{ color: "var(--m-text-muted)" }}>
          All-time downloads: {formatDataSize(row.totalBytes)} · {row.totalDownloads} files
        </span>
        <button
          type="button"
          onClick={onDownload}
          disabled={downloading}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-60"
          style={{ background: "rgba(26,53,87,0.08)", color: "#1A3557" }}
          aria-label={`Download CSV report for ${row.schoolName}`}
          title="Download CSV"
        >
          <Download className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onDownloadXlsx}
          disabled={downloadingXlsx}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg disabled:opacity-60"
          style={{ background: "rgba(26,53,87,0.08)", color: "#1A3557" }}
          aria-label={`Download Excel report for ${row.schoolName}`}
          title="Download Excel"
        >
          <FileSpreadsheet className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

function Metric({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="flex-1">
      <div className="text-sm font-semibold" style={{ color: "var(--m-text-muted)" }}>
        {label}
      </div>
      <div className="text-xl font-extrabold" style={{ color: "var(--m-text)" }}>
        {value}
      </div>
      <div className="text-sm leading-snug" style={{ color: "var(--m-text-muted)" }}>
        {sub}
      </div>
    </div>
  );
}

function Divider() {
  return <div className="mx-2 self-stretch" style={{ width: 1, background: "var(--m-border)" }} />;
}

function ReportMonthPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (monthKey: string) => void;
}) {
  const max = currentOttMonthKey();
  return (
    <label
      className="mb-3 inline-flex max-w-full flex-wrap items-center gap-2 rounded-full px-3 py-1.5"
      style={{ background: "rgba(26,53,87,0.08)" }}
    >
      <CalendarDays className="h-3.5 w-3.5 shrink-0" style={{ color: "#1A3557" }} />
      <span className="text-xs font-bold" style={{ color: "#1A3557" }}>
        Report month
      </span>
      <input
        type="month"
        value={value}
        max={max}
        onChange={(e) => {
          const next = String(e.target.value || "").trim();
          if (/^\d{4}-\d{2}$/.test(next)) onChange(next);
        }}
        className="rounded-md border-0 bg-white/80 px-2 py-0.5 text-xs font-bold outline-none"
        style={{ color: "#1A3557" }}
        aria-label="Select report month"
      />
      <span className="text-[11px] font-semibold" style={{ color: "rgba(26,53,87,0.7)" }}>
        {formatMonthKey(value)}
      </span>
    </label>
  );
}

function ReportTabBar({
  value,
  onChange,
}: {
  value: ReportTab;
  onChange: (tab: ReportTab) => void;
}) {
  const tabs: { id: ReportTab; label: string }[] = [
    { id: "schools", label: "School usage" },
    { id: "module-usage", label: "Module usage" },
    { id: "abacus", label: "Abacus" },
    { id: "logins", label: "Daily logins" },
    { id: "inactive", label: "Inactive users" },
  ];
  return (
    <div
      className="mb-4 flex gap-1 rounded-2xl border p-1"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      {tabs.map((tab) => {
        const active = value === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className="flex-1 rounded-xl px-3 py-2 text-sm font-bold transition-colors"
            style={{
              background: active ? "rgba(26,53,87,0.12)" : "transparent",
              color: active ? "#1A3557" : "var(--m-text-muted)",
            }}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

function InactiveUserCard({ row }: { row: InactiveOttUserRow }) {
  return (
    <div
      className="mb-2 rounded-2xl border p-3.5"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold" style={{ color: "var(--m-text)" }}>
            {row.name}
          </div>
          <div className="text-xs capitalize" style={{ color: "var(--m-text-muted)" }}>
            {row.role} · {row.schoolName}
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--m-text-muted)" }}>
            {row.email || row.username || "—"}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-sm font-extrabold" style={{ color: "#C0392B" }}>
            {row.neverActive ? "Never active" : `${row.daysInactive ?? "—"}d inactive`}
          </div>
          <div className="text-[11px]" style={{ color: "var(--m-text-muted)" }}>
            Last OTT: {row.neverActive ? "—" : formatWhen(row.lastActiveAt)}
          </div>
        </div>
      </div>
    </div>
  );
}

function InactiveUsersReportPanel() {
  const { toast } = useToast();
  const [threshold, setThreshold] = useState<InactiveThreshold>(7);
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<InactiveOttUsersReport | null>(null);
  const [query, setQuery] = useState("");
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setReport(await fetchInactiveOttUsers(threshold));
    setLoading(false);
  }, [threshold]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const rows = report?.users ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.schoolName.toLowerCase().includes(q) ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.username || "").toLowerCase().includes(q),
    );
  }, [report?.users, query]);

  const exportCsv = async () => {
    if (!report || exporting) return;
    setExporting(true);
    try {
      const csv = buildInactiveUsersCsv(report);
      const filename = `ott-inactive-users-${report.inactiveDays}d.csv`;
      const res = await saveCsvReportFile(filename, csv);
      if (res.cancelled) return;
      if (!res.ok) {
        toast({
          title: "Download failed",
          description: res.message || "Could not save the report.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Report saved", description: "Inactive users CSV saved." });
    } catch {
      toast({
        title: "Download failed",
        description: "Could not save the report.",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <label
          className="inline-flex items-center gap-2 rounded-full px-3 py-1.5"
          style={{ background: "rgba(26,53,87,0.08)" }}
        >
          <Users className="h-3.5 w-3.5" style={{ color: "#1A3557" }} />
          <span className="text-xs font-bold" style={{ color: "#1A3557" }}>
            Threshold
          </span>
          <select
            value={threshold}
            onChange={(e) => setThreshold(Number(e.target.value) === 15 ? 15 : 7)}
            className="rounded-md border-0 bg-white/80 px-2 py-0.5 text-xs font-bold outline-none"
            style={{ color: "#1A3557" }}
            aria-label="Inactive threshold"
          >
            <option value={7}>Inactive ≥ 1 week</option>
            <option value={15}>Inactive ≥ 15 days</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => void exportCsv()}
          disabled={!report?.users.length || exporting}
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold disabled:opacity-60"
          style={{ background: "rgba(26,53,87,0.08)", color: "#1A3557" }}
        >
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          Export CSV
        </button>
      </div>

      <p className="mb-4 text-xs" style={{ color: "var(--m-text-muted)" }}>
        Users with no OTT watch, stream, or download activity in the selected window — the inverse of
        DAU/WAU-style engagement.
      </p>

      {loading ? (
        <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading inactive users…
        </div>
      ) : !report ? (
        <EmptyRow text="Could not load inactive users. Try again later." />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <SaStatCard
              label="Inactive users"
              value={report.inactiveCount.toLocaleString()}
              hint={threshold === 15 ? "No activity ≥ 15 days" : "No activity ≥ 1 week"}
              icon={Users}
              accent="navy"
              valueSingleLine
            />
            <SaStatCard
              label="Enrolled users"
              value={report.totalEnrolled.toLocaleString()}
              hint="Active student & teacher accounts"
              icon={Users}
              accent="sky"
              valueSingleLine
            />
            <SaStatCard
              label="Never active"
              value={report.users.filter((u) => u.neverActive).length.toLocaleString()}
              hint="No OTT activity recorded"
              icon={Clock}
              accent="gold"
              valueSingleLine
            />
          </div>

          <div className="relative mb-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--m-text-muted)" }}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, school, email"
              className="w-full rounded-2xl border py-3 pl-9 pr-3 text-sm outline-none"
              style={{
                background: "var(--m-surface)",
                borderColor: "var(--m-border)",
                color: "var(--m-text)",
              }}
            />
          </div>

          <SectionTitle title="Inactive users" count={filtered.length} />
          {filtered.length === 0 ? (
            <EmptyRow
              text={
                query
                  ? "No users match your search."
                  : "No inactive users for this threshold."
              }
            />
          ) : (
            filtered.map((u) => <InactiveUserCard key={`${u.role}-${u.userId}`} row={u} />)
          )}
        </>
      )}
    </>
  );
}

function loginRoleLabel(role: string): string {
  if (role === "admin") return "School login";
  if (role === "teacher") return "Teacher";
  return "Student";
}

function DailyLoginCard({ row }: { row: DailyLoginRow }) {
  return (
    <div
      className="mb-2 rounded-2xl border p-3.5"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate font-bold" style={{ color: "var(--m-text)" }}>
            {row.name}
          </div>
          <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
            {loginRoleLabel(row.role)} · {row.schoolName || "School not linked"}
          </div>
          <div className="mt-1 text-xs" style={{ color: "var(--m-text-muted)" }}>
            {row.username || row.email || "—"}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-sm font-extrabold" style={{ color: "#1A3557" }}>
            {formatWhen(row.loggedInAt)}
          </div>
          <div className="text-[11px]" style={{ color: "var(--m-text-muted)" }}>
            {row.loginCount > 1 ? `${row.loginCount} sign-ins` : "Signed in"}
          </div>
        </div>
      </div>
    </div>
  );
}

function DailyLoginReportPanel() {
  const [date, setDate] = useState(todayLoginReportDate);
  const [loading, setLoading] = useState(true);
  const [report, setReport] = useState<DailyLoginReport | null>(null);
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setReport(await fetchDailyLoginReport(date));
    setLoading(false);
  }, [date]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const rows = report?.users ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (row) =>
        row.name.toLowerCase().includes(q) ||
        row.schoolName.toLowerCase().includes(q) ||
        (row.email || "").toLowerCase().includes(q) ||
        (row.username || "").toLowerCase().includes(q),
    );
  }, [report?.users, query]);

  const maxDate = todayLoginReportDate();

  return (
    <>
      <label
        className="mb-3 inline-flex max-w-full flex-wrap items-center gap-2 rounded-full px-3 py-1.5"
        style={{ background: "rgba(26,53,87,0.08)" }}
      >
        <CalendarDays className="h-3.5 w-3.5 shrink-0" style={{ color: "#1A3557" }} />
        <span className="text-xs font-bold" style={{ color: "#1A3557" }}>
          Login date
        </span>
        <input
          type="date"
          value={date}
          max={maxDate}
          onChange={(event) => {
            const next = String(event.target.value || "").trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(next)) setDate(next);
          }}
          className="rounded-md border-0 bg-white/80 px-2 py-0.5 text-xs font-bold outline-none"
          style={{ color: "#1A3557" }}
          aria-label="Select login date"
        />
      </label>

      <p className="mb-4 text-xs" style={{ color: "var(--m-text-muted)" }}>
        Students, teachers, and school logins who signed in on this date (India time). Each person is
        counted once. Sign-ins from before this report was added appear only when that day is still
        their latest login.
      </p>

      {loading ? (
        <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading logins…
        </div>
      ) : !report ? (
        <EmptyRow text="Could not load logins for this date. Try again later." />
      ) : (
        <>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SaStatCard
              label="Users logged in"
              value={report.userCount.toLocaleString()}
              hint={date}
              icon={Users}
              accent="navy"
              valueSingleLine
            />
            <SaStatCard
              label="Students"
              value={report.studentCount.toLocaleString()}
              hint="Signed in this day"
              icon={Users}
              accent="emerald"
              valueSingleLine
            />
            <SaStatCard
              label="Teachers"
              value={report.teacherCount.toLocaleString()}
              hint="Signed in this day"
              icon={Users}
              accent="sky"
              valueSingleLine
            />
            <SaStatCard
              label="School logins"
              value={report.schoolLoginCount.toLocaleString()}
              hint="Signed in this day"
              icon={Users}
              accent="gold"
              valueSingleLine
            />
          </div>

          <div className="relative mb-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--m-text-muted)" }}
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, school, username"
              aria-label="Search users who logged in"
              className="w-full rounded-2xl border py-3 pl-9 pr-3 text-sm outline-none"
              style={{
                background: "var(--m-surface)",
                borderColor: "var(--m-border)",
                color: "var(--m-text)",
              }}
            />
          </div>

          <SectionTitle title="Logged in" count={filtered.length} />
          {filtered.length === 0 ? (
            <EmptyRow
              text={query ? "No users match your search." : "No users logged in on this date."}
            />
          ) : (
            filtered.map((row) => <DailyLoginCard key={`${row.role}-${row.userId}`} row={row} />)
          )}
        </>
      )}
    </>
  );
}

function formatWhen(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function roleLabel(role: string): string {
  if (role === "admin") return "School login";
  return role === "teacher" ? "Teacher" : "Student";
}

function userIdentityLine(row: SchoolOttUserUsageRow): string {
  if (row.role === "admin") return "School login";
  if (row.role === "teacher") {
    const subjects = (row.subjects || []).join(", ");
    return subjects ? `Subjects: ${subjects}` : "Subjects: —";
  }
  const cls =
    row.classAndSection ||
    row.assignedClass?.name ||
    [row.assignedClass?.classNumber, row.assignedClass?.section].filter(Boolean).join("-") ||
    "—";
  return `Class: ${cls}`;
}

export function UserDetailCard({ row, onClick }: { row: SchoolOttUserUsageRow; onClick: () => void }) {
  const isTeacher = row.role === "teacher";
  const isSchoolLogin = row.role === "admin";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`View video details for ${row.username || row.email || row.name}`}
      className="mb-2 flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{
          background: isSchoolLogin
            ? "rgba(180,83,9,0.12)"
            : isTeacher
              ? "rgba(14,165,233,0.12)"
              : "rgba(26,53,87,0.1)",
        }}
      >
        <Users className="h-5 w-5" style={{ color: isSchoolLogin ? "#B45309" : isTeacher ? "#0EA5E9" : "#1A3557" }} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-bold" style={{ color: "var(--m-text)" }}>
          {row.name}
        </div>
        <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
          <span className="font-semibold underline underline-offset-2">{row.username || row.email || "—"}</span> · {userIdentityLine(row)}
        </div>
        <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
          Last login: {formatWhen(row.lastLoginAt)} ·{" "}
          {(row.daysActiveOver10Min ?? 0).toLocaleString()} active days (≥10 min) · Watch{" "}
          {formatWatch(row.totalWatchMinutes ?? 0)} · EXE {formatWatch(row.exeWatchMinutes ?? 0)} · APK{" "}
          {formatWatch(row.apkWatchMinutes ?? 0)} · {row.videosStarted ?? 0} started ·{" "}
          {row.videosCompleted ?? 0} completed ({row.completionRate ?? 0}%)
        </div>
        <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
          Last watched: {row.lastWatchedTitle || "—"}
          {row.lastWatchedAt ? ` · ${formatWhen(row.lastWatchedAt)}` : ""}
        </div>
        <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
          Streams: {(row.totalStreamViews ?? 0).toLocaleString()} · Downloads:{" "}
          {(row.monthDownloadCount ?? 0).toLocaleString()} videos this month ·{" "}
          {formatDataSize(row.monthBytes)} this month · {formatDataSize(row.allTimeBytes)} all-time
        </div>
      </div>
      <ChevronRight className="h-5 w-5 shrink-0 self-center text-sky-600" aria-hidden="true" />
    </button>
  );
}

function WatchLogCard({ row }: { row: SchoolOttWatchLogRow }) {
  return (
    <div
      className="mb-2 flex items-start gap-3 rounded-2xl border p-3.5"
      style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{ background: "rgba(14,165,233,0.12)" }}
      >
        <PlayCircle className="h-5 w-5" style={{ color: "#0EA5E9" }} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate font-bold" style={{ color: "var(--m-text)" }}>
          {row.videoTitle}
        </div>
        <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
          {row.name} · {roleLabel(row.role)}
        </div>
        <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
          {formatWatch(row.watchMinutes)} · {row.progressPercent ?? 0}% ·{" "}
          {row.completed ? "Completed" : "In progress"} · {formatWhen(row.lastWatchedAt)}
        </div>
      </div>
    </div>
  );
}

/* ── Detail (drill-down) ── */
export function SchoolDetail({
  schoolId,
  schoolName,
  monthKey,
  onMonthKeyChange,
  onBack,
}: {
  schoolId: string;
  schoolName: string;
  monthKey: string;
  onMonthKeyChange: (monthKey: string) => void;
  onBack: () => void;
}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<SchoolOttUsageDetail | null>(null);
  const [watchLog, setWatchLog] = useState<SchoolOttWatchLogRow[]>([]);
  // fetchSchoolOttWatchLog returns null only on failure here (schoolId is set) (HUI-043).
  const [watchLogError, setWatchLogError] = useState(false);
  const detailRequest = useRef(0);
  const [selectedUser, setSelectedUser] = useState<SchoolOttUserUsageRow | null>(null);
  const [resetting, setResetting] = useState(false);
  const [downloadingXlsx, setDownloadingXlsx] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const request = ++detailRequest.current;
    const [usage, log] = await Promise.all([
      fetchSchoolOttUsageDetail(schoolId, monthKey),
      fetchSchoolOttWatchLog(schoolId, monthKey),
    ]);
    if (request !== detailRequest.current) return;
    setDetail(usage);
    setWatchLog(log?.rows || []);
    setWatchLogError(log === null);
    setLoading(false);
  }, [schoolId, monthKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleReset = async () => {
    const monthLabel = formatMonthKey(monthKey);
    if (!window.confirm(`Reset this school's counted downloads for ${monthLabel}?`)) return;
    setResetting(true);
    const res = await resetSchoolOttQuota(schoolId, monthKey);
    setResetting(false);
    toast({
      title: res.ok ? "Quota reset" : "Reset failed",
      description: res.message || (res.ok ? "Counted downloads cleared." : "Try again."),
      variant: res.ok ? "default" : "destructive",
    });
    if (res.ok) void load();
  };

  const handleDownloadReport = async () => {
    if (!detail) return;
    if (watchLogError) {
      toast({ title: "Watch log not loaded", description: "Retry loading the watch log before exporting, or the report would show no activity.", variant: "destructive" });
      return;
    }
    const csv = buildSchoolDetailReportCsv(detail, {
      users: detail.users || [],
      watchLog,
    });
    const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.csv`;
    const res = await saveCsvReportFile(filename, csv);
    if (res.cancelled) return;
    if (!res.ok) {
      toast({
        title: "Download failed",
        description: res.message || "Could not save the report.",
        variant: "destructive",
      });
      return;
    }
    toast({ title: "Report saved", description: `${detail.schoolName} CSV saved.` });
  };

  const handleDownloadReportXlsx = async () => {
    if (!detail) return;
    if (watchLogError) {
      toast({ title: "Watch log not loaded", description: "Retry loading the watch log before exporting, or the report would show no activity.", variant: "destructive" });
      return;
    }
    setDownloadingXlsx(true);
    try {
      const wb = buildSchoolDetailReportWorkbook(detail, {
        users: detail.users || [],
        watchLog,
      });
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.xlsx`;
      const res = await saveXlsxReportFile(filename, workbookToArray(wb));
      if (res.cancelled) return;
      if (!res.ok) {
        toast({
          title: "Download failed",
          description: res.message || "Could not save the report.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Report saved", description: `${detail.schoolName} Excel report saved.` });
    } finally {
      setDownloadingXlsx(false);
    }
  };

  const s = detail?.summary;
  const schoolLogins = (detail?.users || []).filter((u) => u.role === "admin");
  const students = (detail?.users || []).filter((u) => u.role === "student");
  const teachers = (detail?.users || []).filter((u) => u.role === "teacher");

  return (
    <div className="vd-content px-4 pb-24 pt-3 sm:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-3 inline-flex items-center gap-1 text-sm font-bold"
        style={{ color: "var(--m-accent)" }}
      >
        <ArrowLeft className="h-4 w-4" /> Back to usage report
      </button>

      <h1 className="text-[26px] font-extrabold leading-tight" style={{ color: "var(--m-text)" }}>
        {detail?.schoolName || schoolName}
      </h1>
      <p className="mb-3 text-sm" style={{ color: "var(--m-text-muted)" }}>
        OTT usage detail — downloads & streams
      </p>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <ReportMonthPicker value={monthKey} onChange={onMonthKeyChange} />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadReport()}
            disabled={!detail}
            className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-bold disabled:opacity-60"
            style={{ borderColor: "var(--m-border)", color: "var(--m-text)" }}
          >
            <Download className="h-4 w-4" /> Download CSV
          </button>
          <button
            type="button"
            onClick={() => void handleDownloadReportXlsx()}
            disabled={!detail || downloadingXlsx}
            className="inline-flex items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-bold disabled:opacity-60"
            style={{ borderColor: "var(--m-border)", color: "var(--m-text)" }}
          >
            <FileSpreadsheet className="h-4 w-4" /> Download Excel
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={resetting}
            className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            style={{ background: "#C0392B" }}
          >
            <RotateCcw className="h-4 w-4" /> {resetting ? "Resetting…" : "Reset quota"}
          </button>
        </div>
      </div>
      <p className="mb-4 text-xs" style={{ color: "var(--m-text-muted)" }}>
        Clears counted downloads for {formatMonthKey(monthKey)} only — streams are not affected.
      </p>

      {loading ? (
        <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading detail…
        </div>
      ) : !detail ? (
        <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Could not load this school&apos;s detail.
        </div>
      ) : (
        <>
          {s?.streamHistoryNote && <p role="note" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{s.streamHistoryNote}</p>}
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SaStatCard
              label="Downloaded GB"
              value={`${s?.monthGB ?? Number(((s?.monthBytes ?? 0) / 1024 ** 3).toFixed(2))} GB`}
              hint={`${s?.monthDownloads ?? 0} files this month`}
              icon={CloudDownload}
              accent="navy"
              valueSingleLine
            />
            <SaStatCard
              label="Days active (≥10 min)"
              value={(s?.daysActiveOver10Min ?? 0).toLocaleString()}
              hint="Calendar days with ≥10 min watch"
              icon={CalendarDays}
              accent="emerald"
              valueSingleLine
            />
            <SaStatCard
              label="Videos downloaded"
              value={(s?.uniqueDownloadedVideos ?? 0).toLocaleString()}
              hint={`${s?.monthDownloads ?? 0} downloads · ${formatMonthKey(monthKey)}`}
              icon={Archive}
              accent="gold"
              valueSingleLine
            />
            <SaStatCard
              label="Videos streamed"
              value={`${(s?.uniqueStreamedVideos ?? 0).toLocaleString()}${s?.streamHistoryIncomplete ? "+" : ""}`}
              hint={`${s?.totalStreams ?? 0} recorded views · ${formatMonthKey(monthKey)}`}
              icon={PlayCircle}
              accent="sky"
              valueSingleLine
            />
            <SaStatCard
              label="MAU"
              value={(s?.mau ?? 0).toLocaleString()}
              hint="Active users · report month"
              icon={Users}
              accent="navy"
              valueSingleLine
            />
            <SaStatCard
              label="WAU"
              value={(s?.wau ?? 0).toLocaleString()}
              hint="Active users · final 7 days in period"
              icon={Users}
              accent="sky"
              valueSingleLine
            />
            <SaStatCard
              label="DAU"
              value={(s?.dau ?? 0).toLocaleString()}
              hint="Active users · final day in period"
              icon={Users}
              accent="emerald"
              valueSingleLine
            />
            <SaStatCard
              label="Watch time"
              value={formatWatch(s?.watchMinutes ?? 0)}
              hint={formatMonthKey(monthKey)}
              icon={Clock}
              accent="gold"
              valueSingleLine
            />
          </div>

          {(s?.lastVideoStreamed || s?.lastVideoDownloaded) && (
            <div
              className="mb-5 grid gap-3 rounded-2xl border p-4 sm:grid-cols-2"
              style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
            >
              <div>
                <div className="text-xs font-semibold" style={{ color: "var(--m-text-muted)" }}>
                  Last video streamed
                </div>
                <div className="mt-1 font-bold" style={{ color: "var(--m-text)" }}>
                  {s?.lastVideoStreamed?.title || "—"}
                </div>
                <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                  {formatWhen(s?.lastVideoStreamed?.at)}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold" style={{ color: "var(--m-text-muted)" }}>
                  Last video downloaded
                </div>
                <div className="mt-1 font-bold" style={{ color: "var(--m-text)" }}>
                  {s?.lastVideoDownloaded?.title || "—"}
                </div>
                <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                  {formatWhen(s?.lastVideoDownloaded?.at)}
                </div>
              </div>
            </div>
          )}

          <SectionTitle title="School login" count={schoolLogins.length} />
          {schoolLogins.length === 0 ? (
            <EmptyRow text="No school login found for this school." />
          ) : (
            schoolLogins.map((u) => <UserDetailCard key={u.userId} row={u} onClick={() => setSelectedUser(u)} />)
          )}

          <div className="h-4" />
          <SectionTitle title="Students" count={students.length} />
          {selectedUser && <OttUserDetailDialog
            key={`${schoolId}-${selectedUser.userId}`}
            schoolId={schoolId}
            userId={selectedUser.userId}
            login={selectedUser.username || selectedUser.email || selectedUser.name}
            onClose={() => setSelectedUser(null)}
          />}
          {students.length === 0 ? (
            <EmptyRow text="No students in this school." />
          ) : (
            students.map((u) => <UserDetailCard key={u.userId} row={u} onClick={() => setSelectedUser(u)} />)
          )}

          <div className="h-4" />
          <SectionTitle title="Teachers" count={teachers.length} />
          {teachers.length === 0 ? (
            <EmptyRow text="No teachers in this school." />
          ) : (
            teachers.map((u) => <UserDetailCard key={u.userId} row={u} onClick={() => setSelectedUser(u)} />)
          )}

          <div className="h-4" />
          <SectionTitle title="Watch log" count={watchLog.length} />
          {watchLogError ? (
            <LoadError message="Could not load the watch log." onRetry={() => void load()} />
          ) : watchLog.length === 0 ? (
            <EmptyRow text="No watch progress recorded." />
          ) : (
            watchLog.map((r) => <WatchLogCard key={`${r.userId}-${r.contentId}`} row={r} />)
          )}

          <div className="h-4" />
          <SectionTitle title="Downloaded videos" count={detail.downloadedVideos.length} />
          <p className="mb-2 text-xs" style={{ color: "var(--m-text-muted)" }}>Video activity is for {formatMonthKey(monthKey)}. Watch percentages appear where month-specific progress was recorded.</p>
          {detail.downloadedVideos.length === 0 ? (
            <EmptyRow text="No downloads recorded for this month." />
          ) : (
            detail.downloadedVideos.map((v) => (
              <div
                key={v.contentId}
                className="mb-2 flex items-center gap-3 rounded-2xl border p-3.5"
                style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
              >
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{ background: "rgba(26,53,87,0.1)" }}
                >
                  <CloudDownload className="h-5 w-5" style={{ color: "#1A3557" }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold" style={{ color: "var(--m-text)" }}>
                    {v.title}
                  </div>
                  <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                    {formatDataSize(v.totalBytes)} · {v.downloadCount} downloads in report month · last {formatWhen(v.lastDownloadedAt)}
                  </div>
                  {v.viewerCount ? (
                    <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                      Avg {v.avgPercentWatched ?? 0}% watched · {v.viewerCount} viewer{v.viewerCount === 1 ? "" : "s"}
                    </div>
                  ) : null}
                </div>
              </div>
            ))
          )}

          <div className="h-4" />
          <SectionTitle title="Streamed videos" count={detail.streamedVideos.length} />
          {detail.streamedVideos.length === 0 ? (
            <EmptyRow text="No streams attributable to this month are recorded." />
          ) : (
            detail.streamedVideos.map((v) => (
              <div
                key={v.contentId}
                className="mb-2 flex items-center gap-3 rounded-2xl border p-3.5"
                style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
              >
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{ background: "rgba(14,165,233,0.12)" }}
                >
                  <PlayCircle className="h-5 w-5" style={{ color: "#0EA5E9" }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-bold" style={{ color: "var(--m-text)" }}>
                    {v.title}
                  </div>
                  <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                    {v.streamViews.toLocaleString()} views · last {formatWhen(v.lastStreamedAt)}
                  </div>
                  {v.viewerCount ? (
                    <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                      Avg {v.avgPercentWatched ?? 0}% watched · {v.viewerCount} viewer{v.viewerCount === 1 ? "" : "s"}
                    </div>
                  ) : null}
                </div>
              </div>
            ))
          )}
        </>
      )}
    </div>
  );
}

function SectionTitle({ title, count }: { title: string; count: number }) {
  return (
    <div className="mb-3 flex items-baseline justify-between">
      <h3 className="text-base font-bold" style={{ color: "var(--m-text)" }}>
        {title}
      </h3>
      <span className="text-xs" style={{ color: "var(--m-text-muted)" }}>
        {count} item{count === 1 ? "" : "s"}
      </span>
    </div>
  );
}

function EmptyRow({ text }: { text: string }) {
  return (
    <div
      className="rounded-2xl border border-dashed py-6 text-center text-sm"
      style={{ borderColor: "var(--m-border)", color: "var(--m-text-muted)" }}
    >
      {text}
    </div>
  );
}

/* ── Main analytics screen ── */
export function SuperAdminAnalyticsMobile({ onBack }: { onBack?: () => void }) {
  const { toast } = useToast();
  const [reportTab, setReportTab] = useState<ReportTab>("schools");
  const [monthKey, setMonthKey] = useState(currentOttMonthKey);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<SchoolsOttUsageAnalytics | null>(null);
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");
  const [downloadingSchoolId, setDownloadingSchoolId] = useState<string | null>(null);
  const [downloadingSchoolIdXlsx, setDownloadingSchoolIdXlsx] = useState<string | null>(null);
  const [exportingAll, setExportingAll] = useState(false);
  const analyticsRequest = useRef(0);
  const [exportingAllXlsx, setExportingAllXlsx] = useState(false);
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(() => {
    try {
      const raw = sessionStorage.getItem("saAnalyticsSchool");
      if (raw) {
        sessionStorage.removeItem("saAnalyticsSchool");
        const parsed = JSON.parse(raw) as { id?: string; name?: string };
        if (parsed?.id) return { id: parsed.id, name: parsed.name || "School" };
      }
    } catch {
      /* ignore */
    }
    return null;
  });

  const load = useCallback(async () => {
    if (reportTab !== "schools") return;
    setLoading(true);
    setLoadError("");
    const request = ++analyticsRequest.current;
    const result = await fetchSchoolsOttUsageAnalytics(monthKey);
    if (request !== analyticsRequest.current) return;
    setData(result.data);
    setLoadError(result.error || "");
    setLoading(false);
  }, [monthKey, reportTab]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const rows = data?.schools ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((s) => s.schoolName.toLowerCase().includes(q));
  }, [data?.schools, query]);

  const maxMonthBytes = useMemo(
    () => Math.max(...(data?.schools.map((s) => s.monthBytes) ?? [0]), 0),
    [data?.schools],
  );

  const downloadSchoolReport = async (row: SchoolOttUsageRow) => {
    setDownloadingSchoolId(row.schoolId);
    try {
      const [detail, watchLog] = await Promise.all([
        fetchSchoolOttUsageDetail(row.schoolId, monthKey),
        fetchSchoolOttWatchLog(row.schoolId, monthKey),
      ]);
      if (!detail) {
        toast({
          title: "Download failed",
          description: "Could not load school report data.",
          variant: "destructive",
        });
        return;
      }
      const csv = buildSchoolDetailReportCsv(detail, {
        users: detail.users || [],
        watchLog: watchLog?.rows || [],
      });
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.csv`;
      const res = await saveCsvReportFile(filename, csv);
      if (res.cancelled) return;
      if (!res.ok) {
        toast({
          title: "Download failed",
          description: res.message || "Could not save the report.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Report saved", description: `${detail.schoolName} CSV saved.` });
    } catch {
      toast({
        title: "Download failed",
        description: "Could not save the report.",
        variant: "destructive",
      });
    } finally {
      setDownloadingSchoolId(null);
    }
  };

  const downloadSchoolReportXlsx = async (row: SchoolOttUsageRow) => {
    setDownloadingSchoolIdXlsx(row.schoolId);
    try {
      const [detail, watchLog] = await Promise.all([
        fetchSchoolOttUsageDetail(row.schoolId, monthKey),
        fetchSchoolOttWatchLog(row.schoolId, monthKey),
      ]);
      if (!detail) {
        toast({
          title: "Download failed",
          description: "Could not load school report data.",
          variant: "destructive",
        });
        return;
      }
      const wb = buildSchoolDetailReportWorkbook(detail, {
        users: detail.users || [],
        watchLog: watchLog?.rows || [],
      });
      const filename = `ott-report-${slugifyReportName(detail.schoolName)}-${detail.monthKey}.xlsx`;
      const res = await saveXlsxReportFile(filename, workbookToArray(wb));
      if (res.cancelled) return;
      if (!res.ok) {
        toast({
          title: "Download failed",
          description: res.message || "Could not save the report.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Report saved", description: `${detail.schoolName} Excel report saved.` });
    } catch {
      toast({
        title: "Download failed",
        description: "Could not save the report.",
        variant: "destructive",
      });
    } finally {
      setDownloadingSchoolIdXlsx(null);
    }
  };

  const downloadAllSchoolsReport = async () => {
    if (!data || !filtered.length || exportingAll) return;
    setExportingAll(true);
    try {
      const csv = buildSchoolsBreakdownCsv(data, filtered);
      const res = await saveCsvReportFile(`ott-schools-${data.monthKey}.csv`, csv);
      if (res.cancelled) return;
      if (!res.ok) {
        toast({
          title: "Download failed",
          description: res.message || "Could not save the report.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Report saved", description: "School breakdown CSV saved." });
    } catch {
      toast({
        title: "Download failed",
        description: "Could not save the report.",
        variant: "destructive",
      });
    } finally {
      setExportingAll(false);
    }
  };

  const downloadAllSchoolsReportXlsx = async () => {
    if (!data || !filtered.length || exportingAllXlsx) return;
    setExportingAllXlsx(true);
    try {
      const wb = buildSchoolsBreakdownWorkbook(data, filtered);
      const res = await saveXlsxReportFile(`ott-schools-${data.monthKey}.xlsx`, workbookToArray(wb));
      if (res.cancelled) return;
      if (!res.ok) {
        toast({
          title: "Download failed",
          description: res.message || "Could not save the report.",
          variant: "destructive",
        });
        return;
      }
      toast({ title: "Report saved", description: "School breakdown Excel report saved." });
    } catch {
      toast({
        title: "Download failed",
        description: "Could not save the report.",
        variant: "destructive",
      });
    } finally {
      setExportingAllXlsx(false);
    }
  };

  if (selected && reportTab === "schools") {
    return (
      <SchoolDetail
        schoolId={selected.id}
        schoolName={selected.name}
        monthKey={monthKey}
        onMonthKeyChange={setMonthKey}
        onBack={() => setSelected(null)}
      />
    );
  }

  const platform = data?.platform;

  return (
    <div className="vd-content px-4 pb-24 pt-3 sm:px-6">
      {onBack ? <SuperAdminBackBar onBack={onBack} /> : null}
      <SaPageHeader
        title="Usage Report"
        subtitle="DAU / WAU / MAU, watch time, downloads, and monthly OTT usage by school"
      />

      <ReportTabBar value={reportTab} onChange={setReportTab} />

      {reportTab === "module-usage" ? (
        <SuperAdminModuleUsageMobile />
      ) : reportTab === "abacus" ? (
        <AbacusUsageReportPanel />
      ) : reportTab === "logins" ? (
        <DailyLoginReportPanel />
      ) : reportTab === "inactive" ? (
        <InactiveUsersReportPanel />
      ) : (
        <>
      <ReportMonthPicker value={monthKey} onChange={setMonthKey} />

      {loading ? (
        <div className="py-16 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading analytics…
        </div>
      ) : (
        <>
      {platform ? (
        <>
          <p className="mb-3 text-xs" style={{ color: "var(--m-text-muted)" }}>
            Showing {formatMonthKey(data?.monthKey || monthKey)} · download quota period
          </p>
          <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <SaStatCard
              label="Downloaded this month"
              value={`${platform.monthGB} GB`}
              hint={`${platform.monthDownloads} files across all schools`}
              icon={CloudDownload}
              accent="navy"
              valueSingleLine
            />
            <SaStatCard
              label="Total streams"
              value={`${platform.totalStreams.toLocaleString()}${platform.streamHistoryIncomplete ? "+" : ""}`}
              hint={platform.streamHistoryIncomplete ? "Recorded views · partial history" : "Stream views in report month"}
              icon={PlayCircle}
              accent="sky"
              valueSingleLine
            />
            <SaStatCard
              label="All-time downloads"
              value={`${platform.totalGB} GB`}
              hint={`${platform.totalDownloads} files saved offline`}
              icon={Archive}
              accent="gold"
              valueSingleLine
            />
            <SaStatCard
              label="Watch time"
              value={formatWatch(platform.totalWatchMinutes)}
              hint="Combined streaming minutes"
              icon={Clock}
              accent="emerald"
              valueSingleLine
            />
            <SaStatCard
              label="MAU"
              value={(platform.mau ?? 0).toLocaleString()}
              hint="Active users · 30 days"
              icon={Users}
              accent="navy"
              valueSingleLine
            />
            <SaStatCard
              label="WAU"
              value={(platform.wau ?? 0).toLocaleString()}
              hint="Active users · 7 days"
              icon={Users}
              accent="sky"
              valueSingleLine
            />
            <SaStatCard
              label="DAU"
              value={(platform.dau ?? 0).toLocaleString()}
              hint="Active users · today"
              icon={Users}
              accent="emerald"
              valueSingleLine
            />
            <SaStatCard
              label="Days active (≥10 min)"
              value={(platform.daysActiveOver10Min ?? 0).toLocaleString()}
              hint="Platform calendar days"
              icon={CalendarDays}
              accent="gold"
              valueSingleLine
            />
          </div>
        </>
      ) : null}

      <div className="mb-3 flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold" style={{ color: "var(--m-text)" }}>
            School breakdown
          </h3>
          <p className="mt-1 text-sm" style={{ color: "var(--m-text-muted)" }}>
            {filtered.length} school{filtered.length === 1 ? "" : "s"}
          </p>
        </div>
        {filtered.length > 0 ? (
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void downloadAllSchoolsReport()}
              disabled={exportingAll}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold disabled:opacity-60"
              style={{ background: "rgba(26,53,87,0.08)", color: "#1A3557" }}
            >
              {exportingAll ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => void downloadAllSchoolsReportXlsx()}
              disabled={exportingAllXlsx}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm font-bold disabled:opacity-60"
              style={{ background: "rgba(26,53,87,0.08)", color: "#1A3557" }}
            >
              {exportingAllXlsx ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-4 w-4" />
              )}
              Export Excel
            </button>
          </div>
        ) : null}
      </div>

      <div className="relative mb-4">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
          style={{ color: "var(--m-text-muted)" }}
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search schools"
          className="w-full rounded-2xl border py-3 pl-9 pr-3 text-sm outline-none"
          style={{
            background: "var(--m-surface)",
            borderColor: "var(--m-border)",
            color: "var(--m-text)",
          }}
        />
      </div>

      {!data ? (
        <EmptyRow
          text={
            loadError ||
            "Could not load analytics. Sign out and sign in again, then retry."
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyRow text={query ? "No schools match your search." : "No schools registered yet."} />
      ) : (
        filtered.map((row, index) => (
          <SchoolUsageCard
            key={row.schoolId}
            row={row}
            rank={index + 1}
            maxMonthBytes={maxMonthBytes}
            onPress={() => setSelected({ id: row.schoolId, name: row.schoolName })}
            onDownload={() => void downloadSchoolReport(row)}
            downloading={downloadingSchoolId === row.schoolId}
            onDownloadXlsx={() => void downloadSchoolReportXlsx(row)}
            downloadingXlsx={downloadingSchoolIdXlsx === row.schoolId}
          />
        ))
      )}
        </>
      )}
        </>
      )}
    </div>
  );
}
