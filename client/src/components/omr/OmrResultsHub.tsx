import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, Folder, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  adminGetOmrTestReport,
  isCbaOmrProgramme,
  adminListOmrAssessments,
  adminListOmrResults,
  adminListOmrTestReports,
  omrResultsToCsv,
  subjectsFromOmrResults,
  teacherGetOmrTestReport,
  teacherListOmrAssessments,
  teacherListOmrResults,
  teacherListOmrTestReports,
  type OmrAssessment,
  type OmrSheetResult,
  type OmrTestReport,
  type OmrTestReportGroup,
} from "@/lib/omr-api";
import {
  assessmentsInTestClass,
  classFolderLabel,
  listOmrClassFoldersForReportTest,
  listOmrClassFoldersForTest,
  listOmrTestFoldersFromAssessments,
  listOmrTestFoldersFromReportGroups,
  reportGroupsInTestClass,
  type OmrBrowseLevel,
} from "@/lib/omr-browse-folders";
import { downloadOmrTestReportCsv } from "@/lib/omr-test-report-csv";
import { downloadTextFile } from "@/lib/download-text-file";
import { useToast } from "@/hooks/use-toast";
import {
  VdBackBar,
  VdButton,
  VdEmptyState,
  VdListRow,
  VdLoading,
  VdPage,
  VdPageHeader,
  VdSegmentTabs,
} from "@/components/desktop/ui/premium";

type Mode = "subject" | "report";

const AUDIENCE_API = {
  admin: {
    listAssessments: adminListOmrAssessments,
    listResults: adminListOmrResults,
    listReportGroups: adminListOmrTestReports,
    getReport: adminGetOmrTestReport,
  },
  teacher: {
    listAssessments: teacherListOmrAssessments,
    listResults: teacherListOmrResults,
    listReportGroups: teacherListOmrTestReports,
    getReport: teacherGetOmrTestReport,
  },
} as const;

function formatPct(n?: number) {
  if (n == null || Number.isNaN(n)) return "—";
  return `${Math.round(n * 10) / 10}%`;
}

function RollNumberSearch({
  value,
  onChange,
  matched,
  total,
}: {
  value: string;
  onChange: (value: string) => void;
  matched: number;
  total: number;
}) {
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3 h-4 w-4" style={{ color: "var(--m-text-muted)" }} />
        <Input
          aria-label="Search by roll number"
          placeholder="Search by roll number"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          className="pl-10 pr-12"
          style={{ background: "var(--m-surface)", color: "var(--m-text)", borderColor: "var(--m-border)" }}
        />
        {value && (
          <button
            type="button"
            aria-label="Clear roll number search"
            onClick={() => onChange("")}
            className="absolute right-0 top-0 flex h-10 w-10 items-center justify-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--m-accent)]"
            style={{ color: "var(--m-text-muted)" }}
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
      </div>
      <p role="status" className="text-sm" style={{ color: "var(--m-text-muted)" }}>
        {matched === 0
          ? "No matching roll number. Try another roll number or clear the search."
          : `Showing ${matched} of ${total} results`}
      </p>
    </div>
  );
}

function ResultsTable({ results, rows }: { results: OmrSheetResult[]; rows: OmrSheetResult[] }) {
  const subjects = useMemo(() => subjectsFromOmrResults(results), [results]);
  return (
    <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--m-border)" }}>
      <table className="min-w-full text-sm">
        <thead style={{ background: "var(--m-surface)", color: "var(--m-text-muted)" }}>
          <tr className="text-left">
            <th className="px-3 py-2">Student</th>
            <th className="px-3 py-2">Roll</th>
            <th className="px-3 py-2">School</th>
            {subjects.map((subject) => (
              <th key={subject} className="px-3 py-2">
                {subject}
              </th>
            ))}
            <th className="px-3 py-2">Total</th>
            <th className="px-3 py-2">%</th>
            <th className="px-3 py-2">Ranks</th>
            <th className="px-3 py-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-t" style={{ borderColor: "var(--m-border)" }}>
              <td className="px-3 py-2" style={{ color: "var(--m-text)" }}>
                {r.studentName || r.rollNumber || "Sheet"}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                {r.rollNumber || "—"}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                {r.schoolName || "—"}
              </td>
              {subjects.map((subject) => {
                const marks = r.subjectMarks?.[subject];
                return (
                  <td key={subject} className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                    {marks ? `${marks.obtained}/${marks.total}` : "—"}
                  </td>
                );
              })}
              <td className="px-3 py-2" style={{ color: "var(--m-text)" }}>
                {r.marksObtained ?? 0}/{r.totalMarks ?? 0}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                {formatPct(r.percentage)}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                sec {r.rankSection ?? "-"} · class {r.rankClass ?? "-"} · school {r.rankSchool ?? "-"} · state {r.stateRankReleased === false && r.rankState == null ? "Not released" : (r.rankState ?? "—")} · national {r.nationalRankReleased === false && r.rankNational == null ? "Not released" : (r.rankNational ?? "—")}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                {r.status}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TestReportTable({ report, rows }: { report: OmrTestReport; rows: OmrTestReport["rows"] }) {
  return (
    <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--m-border)" }}>
      <table className="min-w-full text-sm">
        <thead style={{ background: "var(--m-surface)", color: "var(--m-text-muted)" }}>
          <tr className="text-left">
            <th className="px-3 py-2">Roll No</th>
            <th className="px-3 py-2">Section</th>
            <th className="px-3 py-2">Student</th>
            <th className="px-3 py-2">School</th>
            {report.subjects.map((subject) => (
              <th key={subject} className="px-3 py-2">
                {subject}
              </th>
            ))}
            <th className="px-3 py-2">Total</th>
            <th className="px-3 py-2">%</th>
            <th className="px-3 py-2">School rank</th><th className="px-3 py-2">State rank</th><th className="px-3 py-2">National rank</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, idx) => (
            <tr key={`${row.schoolName || ""}-${row.section || ""}-${row.rollNumber || idx}`} className="border-t" style={{ borderColor: "var(--m-border)" }}>
              <td className="px-3 py-2" style={{ color: "var(--m-text)" }}>
                {row.rollNumber || "—"}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                {row.section || "—"}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                {row.studentName || "—"}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                {row.schoolName || "—"}
              </td>
              {report.subjects.map((subject) => (
                <td key={subject} className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                  {row.marks[subject] ? `${row.marks[subject].obtained}/${row.marks[subject].total}` : "—"}
                </td>
              ))}
              <td className="px-3 py-2 font-bold" style={{ color: "var(--m-text)" }}>
                {row.total}
              </td>
              <td className="px-3 py-2" style={{ color: "var(--m-text-muted)" }}>
                {formatPct(row.percentage)}
              </td>
              <td className="px-3 py-2 font-bold" style={{ color: "var(--m-accent)" }}>
                #{row.rankSchool ?? "—"}
              </td>
              <td className="px-3 py-2">
                {row.stateRankReleased === false && row.rankState == null
                  ? "Not released"
                  : `${row.rankState ?? "—"} (${row.state || "State not set"})`}
              </td>
              <td className="px-3 py-2">
                {row.nationalRankReleased === false && row.rankNational == null ? "Not released" : (row.rankNational ?? "—")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Admin/teacher-facing OMR Results — desktop (.exe) parity with the mobile
 * app's AssessmentResultsHub: subject-wise per-paper results, plus a
 * combined "Test Report" (all subjects of one class test merged) view. */
export function OmrResultsHub({
  audience,
  title = "OMR Results",
  onBack,
}: {
  audience: "admin" | "teacher";
  title?: string;
  onBack?: () => void;
}) {
  const { toast } = useToast();
  const api = AUDIENCE_API[audience];

  const [mode, setMode] = useState<Mode>("subject");

  const [loading, setLoading] = useState(true);
  const [assessments, setAssessments] = useState<OmrAssessment[]>([]);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [results, setResults] = useState<OmrSheetResult[]>([]);
  const [resultsLoading, setResultsLoading] = useState(false);
  const [resultsDownloading, setResultsDownloading] = useState(false);

  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groups, setGroups] = useState<OmrTestReportGroup[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<OmrTestReportGroup | null>(null);
  const [report, setReport] = useState<OmrTestReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportDownloading, setReportDownloading] = useState(false);
  const [subjectBrowse, setSubjectBrowse] = useState<OmrBrowseLevel>({ level: "tests" });
  const [reportBrowse, setReportBrowse] = useState<OmrBrowseLevel>({ level: "tests" });
  const [rollSearch, setRollSearch] = useState("");
  const rollQuery = rollSearch.trim().toLowerCase();
  const filteredResults = useMemo(
    () => rollQuery ? results.filter((row) => (row.rollNumber ?? "").toLowerCase().includes(rollQuery)) : results,
    [results, rollQuery],
  );
  const filteredReportRows = useMemo(
    () => {
      const rows = report?.rows ?? [];
      return rollQuery ? rows.filter((row) => (row.rollNumber ?? "").toLowerCase().includes(rollQuery)) : rows;
    },
    [report, rollQuery],
  );

  const subjectTestFolders = useMemo(
    () => listOmrTestFoldersFromAssessments(assessments),
    [assessments],
  );
  const subjectClassFolders = useMemo(
    () =>
      subjectBrowse.level === "classes" || subjectBrowse.level === "items"
        ? listOmrClassFoldersForTest(assessments, subjectBrowse.testName)
        : [],
    [assessments, subjectBrowse],
  );
  const subjectClassAssessments = useMemo(
    () =>
      subjectBrowse.level === "items"
        ? assessmentsInTestClass(assessments, subjectBrowse.testName, subjectBrowse.classNumber)
        : [],
    [assessments, subjectBrowse],
  );
  const reportTestFolders = useMemo(
    () => listOmrTestFoldersFromReportGroups(groups),
    [groups],
  );
  const reportClassFolders = useMemo(
    () =>
      reportBrowse.level === "classes" || reportBrowse.level === "items"
        ? listOmrClassFoldersForReportTest(groups, reportBrowse.testName)
        : [],
    [groups, reportBrowse],
  );
  const reportClassGroups = useMemo(
    () =>
      reportBrowse.level === "items"
        ? reportGroupsInTestClass(groups, reportBrowse.testName, reportBrowse.classNumber)
        : [],
    [groups, reportBrowse],
  );

  const loadAssessments = useCallback(async () => {
    setLoading(true);
    try {
      setAssessments(await api.listAssessments());
    } catch (e) {
      toast({
        title: "Failed to load",
        description: e instanceof Error ? e.message : "Could not load OMR assessments",
        variant: "destructive",
      });
      setAssessments([]);
    } finally {
      setLoading(false);
    }
  }, [api, toast]);

  const loadGroups = useCallback(async () => {
    setGroupsLoading(true);
    try {
      setGroups(await api.listReportGroups());
    } catch (e) {
      toast({
        title: "Failed to load",
        description: e instanceof Error ? e.message : "Could not load test reports",
        variant: "destructive",
      });
      setGroups([]);
    } finally {
      setGroupsLoading(false);
    }
  }, [api, toast]);

  useEffect(() => {
    void loadAssessments();
  }, [loadAssessments]);

  useEffect(() => {
    if (mode === "report" && !selectedGroup && groups.length === 0) void loadGroups();
  }, [mode, selectedGroup, groups.length, loadGroups]);

  const openResults = async (row: OmrAssessment) => {
    setRollSearch("");
    setSelected(row);
    setResultsLoading(true);
    try {
      setResults(await api.listResults(row.id));
    } catch (e) {
      toast({
        title: "Results failed",
        description: e instanceof Error ? e.message : "Could not load results",
        variant: "destructive",
      });
      setResults([]);
    } finally {
      setResultsLoading(false);
    }
  };

  const openReport = async (group: OmrTestReportGroup) => {
    setRollSearch("");
    setSelectedGroup(group);
    setReportLoading(true);
    try {
      setReport(await api.getReport(group));
    } catch (e) {
      toast({
        title: "Report failed",
        description: e instanceof Error ? e.message : "Could not load test report",
        variant: "destructive",
      });
      setReport(null);
    } finally {
      setReportLoading(false);
    }
  };

  const downloadResultsCsv = async () => {
    if (!results.length || !selected) return;
    setResultsDownloading(true);
    try {
      const filename = `${(selected.name || "omr-results").replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`;
      const csv = omrResultsToCsv(results, {
        assessmentName: selected.name,
        subjects: subjectsFromOmrResults(results),
        resultFormat: isCbaOmrProgramme(selected.productCode, selected.productName) ? 'responses' : 'marks',
        questionCount: selected.totalQuestions,
      });
      const saved = await downloadTextFile(filename, `﻿${csv}`);
      if (!saved.ok && !saved.cancelled) {
        toast({
          title: "CSV download failed",
          description: saved.message || "Could not save the results CSV",
          variant: "destructive",
        });
      }
    } finally {
      setResultsDownloading(false);
    }
  };

  const downloadReportCsv = async () => {
    if (!report) return;
    setReportDownloading(true);
    try {
      const saved = await downloadOmrTestReportCsv(report);
      if (!saved.ok && !saved.cancelled) {
        toast({
          title: "CSV download failed",
          description: saved.message || "Could not save the test report CSV",
          variant: "destructive",
        });
      }
    } finally {
      setReportDownloading(false);
    }
  };

  // ── Drilled-in: subject-wise results for one assessment ──────────────
  if (mode === "subject" && selected) {
    return (
      <VdPage className="pt-4">
        <VdBackBar
          onBack={() => {
            setSelected(null);
            setResults([]);
          }}
          label="Back to assessments"
        />
        <VdPageHeader title={selected.name} subtitle="Results & ranks — your school" size="md" />
        {resultsLoading ? (
          <VdLoading />
        ) : results.length === 0 ? (
          <VdEmptyState icon={FileSpreadsheet} message="Teachers have not submitted scanned sheets for this assessment yet." />
        ) : (
          <div className="space-y-3">
            <VdButton
              label={
                resultsDownloading
                  ? "Saving…"
                  : isCbaOmrProgramme(selected.productCode, selected.productName)
                    ? "Download response sheet"
                    : "Download CSV (subject-wise)"
              }
              variant="outline"
              onClick={() => void downloadResultsCsv()}
              loading={resultsDownloading}
            />
            <RollNumberSearch value={rollSearch} onChange={setRollSearch} matched={filteredResults.length} total={results.length} />
            {filteredResults.length > 0 && <ResultsTable results={results} rows={filteredResults} />}
          </div>
        )}
      </VdPage>
    );
  }

  // ── Drilled-in: combined subject-by-subject report for one class test ─
  if (mode === "report" && selectedGroup) {
    return (
      <VdPage className="pt-4">
        <VdBackBar
          onBack={() => {
            setSelectedGroup(null);
            setReport(null);
          }}
          label="Back to test reports"
        />
        <VdPageHeader
          title={selectedGroup.name}
          subtitle={
            selectedGroup.testName
              ? `${selectedGroup.testName} — combined test report · your school`
              : "Combined test report · your school"
          }
          size="md"
        />
        {reportLoading ? (
          <VdLoading />
        ) : report && report.rows.length > 0 ? (
          <div className="space-y-3">
            <VdButton
              label={
                reportDownloading
                  ? "Saving…"
                  : report?.resultFormat === "responses"
                    ? "Download response sheet"
                    : "Download CSV"
              }
              variant="outline"
              onClick={() => void downloadReportCsv()}
              loading={reportDownloading}
            />
            <RollNumberSearch value={rollSearch} onChange={setRollSearch} matched={filteredReportRows.length} total={report.rows.length} />
            {filteredReportRows.length > 0 && <TestReportTable report={report} rows={filteredReportRows} />}
          </div>
        ) : (
          <VdEmptyState icon={FileSpreadsheet} message="No scanned sheets found for this test." />
        )}
      </VdPage>
    );
  }

  // ── List view ──────────────────────────────────────────────────────
  const listBack = () => {
    if (mode === "subject") {
      if (subjectBrowse.level === "items") {
        setSubjectBrowse({ level: "classes", testName: subjectBrowse.testName });
        return;
      }
      if (subjectBrowse.level === "classes") {
        setSubjectBrowse({ level: "tests" });
        return;
      }
    } else {
      if (reportBrowse.level === "items") {
        setReportBrowse({ level: "classes", testName: reportBrowse.testName });
        return;
      }
      if (reportBrowse.level === "classes") {
        setReportBrowse({ level: "tests" });
        return;
      }
    }
    onBack?.();
  };

  const listSubtitle =
    mode === "subject"
      ? subjectBrowse.level === "items"
        ? `${subjectBrowse.testName} · ${classFolderLabel(subjectBrowse.classNumber)}`
        : subjectBrowse.level === "classes"
          ? subjectBrowse.testName
          : "Choose a test"
      : reportBrowse.level === "items"
        ? `${reportBrowse.testName} · ${classFolderLabel(reportBrowse.classNumber)}`
        : reportBrowse.level === "classes"
          ? reportBrowse.testName
          : "Choose a test";

  const listLevel = mode === "subject" ? subjectBrowse.level : reportBrowse.level;
  const nestedBackLabel =
    listLevel === "items" ? "Back to classes" : "Back to tests";

  return (
    <VdPage className="pt-4">
      {listLevel !== "tests" ? (
        <VdBackBar onBack={listBack} label={nestedBackLabel} />
      ) : onBack ? (
        <VdBackBar onBack={onBack} label="Back to Account" />
      ) : null}
      <VdPageHeader title={title} subtitle={listSubtitle} size="md" />
      <div className="mb-4">
        <VdSegmentTabs
          tabs={[
            { id: "subject" as Mode, label: "By Subject" },
            { id: "report" as Mode, label: "Test Report (Class-wise)" },
          ]}
          active={mode}
          onChange={(next) => {
            setMode(next);
            setSubjectBrowse({ level: "tests" });
            setReportBrowse({ level: "tests" });
          }}
        />
      </div>

      {mode === "subject" ? (
        loading ? (
          <VdLoading />
        ) : assessments.length === 0 ? (
          <VdEmptyState
            icon={FileSpreadsheet}
            message="No published OMR papers for your school's programs yet. Ask Super Admin to publish the paper (not Save Draft)."
          />
        ) : subjectBrowse.level === "tests" ? (
          <div className="space-y-2">
            {subjectTestFolders.map((folder) => (
              <VdListRow
                key={folder.testName}
                title={folder.testName}
                subtitle={`${folder.classCount} class${folder.classCount === 1 ? "" : "es"} · ${folder.itemCount} paper${folder.itemCount === 1 ? "" : "s"}`}
                icon={Folder}
                onClick={() => setSubjectBrowse({ level: "classes", testName: folder.testName })}
              />
            ))}
          </div>
        ) : subjectBrowse.level === "classes" ? (
          <div className="space-y-2">
            {subjectClassFolders.map((folder) => (
              <VdListRow
                key={folder.classNumber}
                title={classFolderLabel(folder.classNumber)}
                subtitle={`${folder.itemCount} paper${folder.itemCount === 1 ? "" : "s"}`}
                icon={Folder}
                onClick={() =>
                  setSubjectBrowse({
                    level: "items",
                    testName: subjectBrowse.testName,
                    classNumber: folder.classNumber,
                  })
                }
              />
            ))}
          </div>
        ) : (
          <div className="space-y-2">
            {subjectClassAssessments.map((a) => (
              <VdListRow
                key={a.id}
                title={a.name}
                subtitle={[a.productCode, `Class ${a.classNumber}`, a.subject, a.status]
                  .filter(Boolean)
                  .join(" · ")}
                onClick={() => void openResults(a)}
              />
            ))}
          </div>
        )
      ) : groupsLoading ? (
        <VdLoading />
      ) : groups.length === 0 ? (
        <VdEmptyState
          icon={Download}
          message="No test reports yet. Reports appear once subject papers sharing a Test Name are published and scanned."
        />
      ) : reportBrowse.level === "tests" ? (
        <div className="space-y-2">
          {reportTestFolders.map((folder) => (
            <VdListRow
              key={folder.testName}
              title={folder.testName}
              subtitle={`${folder.classCount} class${folder.classCount === 1 ? "" : "es"} · ${folder.itemCount} report${folder.itemCount === 1 ? "" : "s"}`}
              icon={Folder}
              onClick={() => setReportBrowse({ level: "classes", testName: folder.testName })}
            />
          ))}
        </div>
      ) : reportBrowse.level === "classes" ? (
        <div className="space-y-2">
          {reportClassFolders.map((folder) => (
            <VdListRow
              key={folder.classNumber}
              title={classFolderLabel(folder.classNumber)}
              subtitle={`${folder.itemCount} report${folder.itemCount === 1 ? "" : "s"}`}
              icon={Folder}
              onClick={() =>
                setReportBrowse({
                  level: "items",
                  testName: reportBrowse.testName,
                  classNumber: folder.classNumber,
                })
              }
            />
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {reportClassGroups.map((g) => (
            <VdListRow
              key={g.key}
              title={g.name}
              subtitle={[g.classNumber ? `Class ${g.classNumber}` : null, g.program, g.stream, g.subjects.join(", ")]
                .filter(Boolean)
                .join(" · ")}
              onClick={() => void openReport(g)}
            />
          ))}
        </div>
      )}
    </VdPage>
  );
}
