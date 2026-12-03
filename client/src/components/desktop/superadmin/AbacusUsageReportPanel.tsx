import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock, LayoutGrid, PlayCircle, Users } from "lucide-react";
import {
  fetchAbacusUsageReport,
  type AbacusPracticeSnapshot,
  type AbacusUsageReport,
  type AbacusUsageUserRow,
} from "@/lib/super-admin/school-ott-analytics";
import { fetchModuleUsageSchools, rangeForPreset, type ModuleUsageDatePreset } from "@/lib/super-admin/module-usage";
import { SaFilterDropdown, SaPanel, SaStatCard } from "./ui";

const DATE_PRESETS: { id: ModuleUsageDatePreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];

function practiceLine(label: string, attempts: number, latest: AbacusPracticeSnapshot | null): string {
  if (!attempts) return `${label}: no finished practice`;
  const score = latest && latest.total > 0 ? `${latest.score}/${latest.total}` : "—";
  const level = [latest?.category, latest?.levelName].filter(Boolean).join(" · ");
  return `${label}: ${attempts} finished${level ? ` · ${level}` : ""} · latest ${score}`;
}

function UserRow({ row }: { row: AbacusUsageUserRow }) {
  return (
    <div className="rounded-2xl border p-3.5" style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}>
      <div className="font-bold" style={{ color: "var(--m-text)" }}>
        {row.name}
      </div>
      <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
        {row.role === "teacher" ? "Teacher" : "Student"} · {row.username || row.email || "—"}
      </div>
      <div className="mt-1 text-xs" style={{ color: "var(--m-text)" }}>
        Digital practice {row.digitalActiveTime} · Physical practice {row.physicalActiveTime} · Tutorial watch{" "}
        {row.tutorialWatchTime || "0s"}
        {row.otherAbacusSeconds > 0 ? ` · Other Abacus ${row.otherAbacusTime}` : ""}
      </div>
      <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
        {practiceLine("Digital", row.digitalAttempts, row.digitalLatest)}
      </div>
      <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
        {practiceLine("Physical", row.physicalAttempts, row.physicalLatest)}
      </div>
      <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
        EXE {row.exeTime} · APK {row.apkTime}
      </div>
    </div>
  );
}

export function AbacusUsageReportPanel() {
  const [preset, setPreset] = useState<ModuleUsageDatePreset>("month");
  const [range, setRange] = useState(() => rangeForPreset("month"));
  const [schoolId, setSchoolId] = useState("");
  const [schools, setSchools] = useState<{ value: string; label: string }[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<AbacusUsageReport | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchModuleUsageSchools().then((rows) => {
      if (cancelled) return;
      setSchools(rows.map((row) => ({ value: row.schoolId, label: row.name || row.schoolCode || "School" })));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const load = useCallback(async () => {
    if (!schoolId) {
      setReport(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setReport(await fetchAbacusUsageReport(schoolId, range.from, range.to));
    setLoading(false);
  }, [schoolId, range.from, range.to]);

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
        row.username.toLowerCase().includes(q) ||
        row.email.toLowerCase().includes(q),
    );
  }, [report?.users, query]);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SaFilterDropdown
          label="School"
          value={schoolId || "choose"}
          onChange={(value) => setSchoolId(value === "choose" ? "" : value)}
          options={[{ value: "choose", label: "Choose a school" }, ...schools]}
        />
        {DATE_PRESETS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setPreset(item.id);
              setRange(rangeForPreset(item.id));
            }}
            className="rounded-full px-3 py-1.5 text-xs font-bold"
            style={{
              background: preset === item.id ? "rgba(26,53,87,0.12)" : "transparent",
              color: preset === item.id ? "#1A3557" : "var(--m-text-muted)",
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {!schoolId ? (
        <p className="py-10 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Choose a school to see each teacher and student’s Abacus time.
        </p>
      ) : loading ? (
        <p className="py-10 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Loading Abacus activity…
        </p>
      ) : !report ? (
        <p className="py-10 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
          Could not load the Abacus report.
        </p>
      ) : (
        <>
          <p className="mb-3 text-xs" style={{ color: "var(--m-text-muted)" }}>
            {report.schoolName} · {report.from === report.to ? report.from : `${report.from} → ${report.to}`} ·{" "}
            {report.timezone}
          </p>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <SaStatCard label="People with activity" value={String(report.activeUsers)} icon={Users} accent="navy" valueSingleLine />
            <SaStatCard label="Digital practice" value={report.digitalActiveTime} hint={`${report.digitalAttempts} finished`} icon={LayoutGrid} accent="emerald" valueSingleLine />
            <SaStatCard label="Physical practice" value={report.physicalActiveTime} hint={`${report.physicalAttempts} finished`} icon={Clock} accent="sky" valueSingleLine />
            <SaStatCard label="Tutorial watch" value={report.tutorialWatchTime || "0s"} hint="Abacus lesson videos" icon={PlayCircle} accent="gold" valueSingleLine />
            <SaStatCard label="People on the roster" value={String(report.userCount)} icon={Users} accent="navy" valueSingleLine />
          </div>
          <SaPanel title="Teachers and students" subtitle="Digital practice, physical practice, tutorial watch time, and finished attempts">
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name or username"
              className="mb-3 w-full rounded-xl border px-3 py-2 text-sm"
              style={{ borderColor: "var(--m-border)", background: "var(--m-surface)", color: "var(--m-text)" }}
            />
            <div className="space-y-2">
              {filtered.map((row) => (
                <UserRow key={row.userId} row={row} />
              ))}
              {!filtered.length ? (
                <p className="py-6 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                  No teachers or students matched.
                </p>
              ) : null}
            </div>
          </SaPanel>
        </>
      )}
    </>
  );
}
