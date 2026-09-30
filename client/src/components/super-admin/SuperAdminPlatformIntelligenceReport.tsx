import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Building2,
  Download,
  FileSpreadsheet,
  Gauge,
  Globe,
  PlayCircle,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  displayValue,
  fetchPlatformIntelligenceReport,
  isAbortLike,
  labelizeKey,
  scalarMetricEntries,
  type PiMetric,
  type PiPeriod,
  type PlatformIntelligenceReport,
} from "@/lib/super-admin/platform-intelligence";
import {
  buildPlatformIntelligenceCsv,
  buildPlatformIntelligenceWorkbook,
  platformIntelligenceReportFilename,
} from "@/lib/super-admin/platform-intelligence-report-export";
import { saveReportFile, saveXlsxReportFile } from "@/lib/desktop/save-report-file";
import { workbookToArray } from "@/lib/super-admin/analytics-report-xlsx";

const PERIODS: { id: PiPeriod; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
];

function MetricGrid({ block }: { block: Record<string, unknown> | undefined }) {
  const entries = scalarMetricEntries(block);
  if (!entries.length) {
    return <p className="py-4 text-center text-sm text-slate-500">No metrics in this section.</p>;
  }
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {entries.map(([key, metric]) => (
        <div
          key={key}
          className="rounded-xl bg-slate-50 p-3"
          title={metric.definition ? `${metric.definition}${metric.source ? ` · ${metric.source}` : ""}` : undefined}
        >
          <p className="text-xs text-slate-500">{labelizeKey(key)}</p>
          <p className="mt-1 text-base font-bold text-slate-900">{displayValue(metric)}</p>
        </div>
      ))}
    </div>
  );
}

function ContentTable({
  title,
  rows,
  valueLabel,
  valueOf,
}: {
  title: string;
  rows: Array<{ contentId: string; title: string; viewers?: number; downloads?: number; watchSeconds?: number; bytes?: number }>;
  valueLabel: string;
  valueOf: (row: (typeof rows)[number]) => string;
}) {
  if (!rows.length) return null;
  return (
    <div>
      <p className="mb-2 text-sm font-semibold text-slate-900">{title}</p>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Content</TableHead>
              <TableHead className="text-right">{valueLabel}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.contentId}>
                <TableCell className="font-medium text-slate-900">{row.title}</TableCell>
                <TableCell className="text-right text-slate-600">{valueOf(row)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

const SERVICE_LABELS: Record<string, string> = {
  applicationExperience: "Application experience",
  applicationServer: "Application server",
  dataServices: "Data services",
  mediaDelivery: "Media delivery",
  objectStorage: "Object storage",
};

function ReliabilityRow({ status }: { status: PiMetric<string> | undefined }) {
  const ok = status?.value === "operational";
  return (
    <Badge
      variant="outline"
      className={`rounded-lg text-xs ${ok ? "border-emerald-300 text-emerald-700" : "border-amber-300 text-amber-700"}`}
    >
      {displayValue(status)}
    </Badge>
  );
}

/**
 * Platform Intelligence — live presence/playback, traffic, OTT engagement,
 * reliability and capacity across the whole platform. Reads the
 * server-authoritative report; every value carries its own definition and
 * source so "not yet instrumented" fields are shown honestly rather than
 * guessed.
 */
export default function SuperAdminPlatformIntelligenceReport() {
  const { toast } = useToast();

  const [period, setPeriod] = useState<PiPeriod>("today");
  const [report, setReport] = useState<PlatformIntelligenceReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<"csv" | "xlsx" | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchPlatformIntelligenceReport(period, controller.signal);
      if (controller.signal.aborted) return;
      setReport(data);
    } catch (err) {
      if (isAbortLike(err, controller.signal)) return;
      setError(err instanceof Error ? err.message : "Could not load platform intelligence");
      setReport(null);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    void load();
    return () => abortRef.current?.abort();
  }, [load]);

  const exportReport = async (kind: "csv" | "xlsx") => {
    if (!report) return;
    setExporting(kind);
    try {
      if (kind === "csv") {
        const csv = buildPlatformIntelligenceCsv(report);
        const result = await saveReportFile(platformIntelligenceReportFilename(report.range, "csv"), csv);
        if (result.cancelled) return;
        if (!result.ok) throw new Error(result.message || "Could not save the CSV");
      } else {
        const wb = buildPlatformIntelligenceWorkbook(report);
        const result = await saveXlsxReportFile(
          platformIntelligenceReportFilename(report.range, "xlsx"),
          workbookToArray(wb),
        );
        if (result.cancelled) return;
        if (!result.ok) throw new Error(result.message || "Could not save the workbook");
      }
      toast({ title: "Export ready", description: "Platform intelligence report saved." });
    } catch (err) {
      toast({
        title: "Export failed",
        description: err instanceof Error ? err.message : "Could not export report",
        variant: "destructive",
      });
    } finally {
      setExporting(null);
    }
  };

  const toolbar = (
    <SuperAdminToolbar>
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((option) => (
          <Button
            key={option.id}
            type="button"
            size="sm"
            variant={period === option.id ? "default" : "outline"}
            className="rounded-xl"
            onClick={() => setPeriod(option.id)}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" className="rounded-xl" onClick={() => void load()} disabled={loading}>
          <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="rounded-xl"
          onClick={() => void exportReport("csv")}
          disabled={!report || exporting !== null}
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
          disabled={!report || exporting !== null}
        >
          <FileSpreadsheet className="mr-2 h-4 w-4" />
          {exporting === "xlsx" ? "Exporting…" : "XLSX"}
        </Button>
      </div>
    </SuperAdminToolbar>
  );

  if (error) {
    return (
      <SuperAdminInnerPage toolbar={toolbar}>
        <SuperAdminEmptyState
          icon={AlertTriangle}
          title="Could not load platform intelligence"
          description={error}
          action={
            <Button type="button" className="rounded-xl" onClick={() => void load()}>
              <RefreshCw className="mr-2 h-4 w-4" />
              Retry
            </Button>
          }
        />
      </SuperAdminInnerPage>
    );
  }

  if (loading && !report) {
    return (
      <SuperAdminInnerPage toolbar={toolbar}>
        <SuperAdminEmptyState icon={Activity} title="Loading platform intelligence" description="Aggregating live presence, playback and engagement…" />
      </SuperAdminInnerPage>
    );
  }

  if (!report) return null;

  const engagement = report.engagement as Record<string, unknown> & {
    mostWatchedContent?: PiMetric<Array<{ contentId: string; title: string; watchSeconds: number; viewers: number }>>;
    mostDownloadedContent?: PiMetric<Array<{ contentId: string; title: string; downloads: number; bytes: number }>>;
  };
  const institutions = report.institutions?.institutions || [];

  return (
    <SuperAdminInnerPage toolbar={toolbar}>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <SuperAdminStatCard label="Total users" value={displayValue(report.snapshot.totalUsers)} icon={Users} accent="navy" />
        <SuperAdminStatCard label="Online now" value={displayValue(report.snapshot.onlineNow)} icon={Activity} accent="emerald" />
        <SuperAdminStatCard label="Concurrent viewers" value={displayValue(report.snapshot.concurrentViewers)} icon={PlayCircle} accent="sky" />
        <SuperAdminStatCard label="Active today" value={displayValue(report.snapshot.activeToday)} icon={Gauge} accent="gold" />
        <SuperAdminStatCard label="Institutions onboarded" value={displayValue(report.snapshot.institutionsOnboarded)} icon={Building2} accent="navy" />
        <SuperAdminStatCard label="Peak concurrency" value={displayValue(report.snapshot.peakConcurrency)} icon={Gauge} accent="emerald" hint="Today, IST" />
        <SuperAdminStatCard label="Availability" value={displayValue(report.snapshot.availability)} icon={ShieldCheck} accent="sky" />
        <SuperAdminStatCard label="Reporting period" value={report.range.label} icon={Globe} accent="gold" />
      </div>

      <SuperAdminInnerCard title="Users" description={report.users.inclusionPolicy as unknown as string}>
        <MetricGrid block={report.users} />
      </SuperAdminInnerCard>

      <SuperAdminInnerCard title="Presence" description="Live — heartbeat within the last 90 seconds">
        <MetricGrid block={report.presence} />
      </SuperAdminInnerCard>

      <SuperAdminInnerCard title="Playback" description="Live — playing within the last 30 seconds">
        <MetricGrid block={report.playback} />
      </SuperAdminInnerCard>

      <SuperAdminInnerCard title="OTT engagement" description="All-time aggregates">
        <div className="space-y-6">
          <MetricGrid block={report.engagement} />
          <ContentTable
            title="Most watched"
            rows={engagement.mostWatchedContent?.value || []}
            valueLabel="Watch time"
            valueOf={(row) => displayValue({ value: row.watchSeconds, display: `${Math.round((row.watchSeconds || 0) / 60)}m · ${row.viewers} viewers` })}
          />
          <ContentTable
            title="Most downloaded"
            rows={engagement.mostDownloadedContent?.value || []}
            valueLabel="Downloads"
            valueOf={(row) => String(row.downloads)}
          />
        </div>
      </SuperAdminInnerCard>

      <SuperAdminInnerCard title="Traffic" description={(report.traffic as { note?: string }).note || "Today, IST"}>
        <MetricGrid block={report.traffic} />
      </SuperAdminInnerCard>

      <SuperAdminInnerCard title="Reliability" description="Point-in-time service status">
        <div className="flex flex-wrap gap-2">
          {Object.entries(SERVICE_LABELS).map(([key, label]) => {
            const block = (report.reliability as Record<string, { currentStatus?: PiMetric<string> }>)[key];
            return (
              <div key={key} className="flex items-center gap-2 rounded-xl border border-slate-200/80 px-3 py-2">
                <span className="text-sm font-medium text-slate-700">{label}</span>
                <ReliabilityRow status={block?.currentStatus} />
              </div>
            );
          })}
        </div>
      </SuperAdminInnerCard>

      <SuperAdminInnerCard title="Capacity" description="Current load vs. verified safe capacity">
        <MetricGrid block={report.capacity} />
      </SuperAdminInnerCard>

      <SuperAdminInnerCard
        title="Institutions"
        description={`${report.institutions.totalInstitutions} total · showing up to ${report.institutions.limit}`}
      >
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>School</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Users</TableHead>
                <TableHead className="text-right">Online now</TableHead>
                <TableHead className="text-right">Watch time</TableHead>
                <TableHead className="text-right">Downloads</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {institutions.map((inst) => (
                <TableRow key={inst.institutionId}>
                  <TableCell>
                    <p className="font-semibold text-slate-900">{inst.name}</p>
                    <p className="text-xs text-slate-500">{inst.code}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={`rounded-lg text-xs ${inst.isActive ? "border-emerald-300 text-emerald-700" : "border-slate-300 text-slate-500"}`}>
                      {inst.isActive ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right text-slate-600">{inst.totalUsers}</TableCell>
                  <TableCell className="text-right text-slate-600">{inst.onlineUsers}</TableCell>
                  <TableCell className="text-right text-slate-600">{Math.round((inst.watchTimeSeconds || 0) / 60)}m</TableCell>
                  <TableCell className="text-right text-slate-600">{inst.downloads}</TableCell>
                </TableRow>
              ))}
              {!institutions.length ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-sm text-slate-500">
                    No institutions registered yet.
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
