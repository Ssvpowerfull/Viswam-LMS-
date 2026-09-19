import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, Folder } from "lucide-react";
import {
  adminGetOmrTestReport,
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

function ResultsTable({ results }: { results: OmrSheetResult[] }) {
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
          {results.map((r) => (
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
                sec {r.rankSection ?? "-"} · class {r.rankClass ?? "-"} · school {r.rankSchool ?? "-"}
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

function TestReportTable({ report }: { report: OmrTestReport }) {
  return (
    <div className="overflow-x-auto rounded-xl border" style={{ borderColor: "var(--m-border)" }}>
      <table className="min-w-full text-sm">
        <thead style={{ background: "var(--m-surface)", color: "var(--m-text-muted)" }}>
          <tr className="text-left">
            <th className="px-3 py-2">Roll No</th>
            <th className="px-3 py-2">Student</th>
            <th className="px-3 py-2">School</th>
            {report.subjects.map((subject) => (
              <th key={subject} className="px-3 py-2">
                {subject}
              </th>
            ))}
            <th className="px-3 py-2">Total</th>
            <th className="px-3 py-2">%</th>
            <th className="px-3 py-2">Rank</th>
          </tr>
        </thead>
        <tbody>
          {report.rows.map((row, idx) => (
            <tr key={`${row.schoolName || ""}-${row.rollNumber || idx}`} className="border-t" style={{ borderColor: "var(--m-border)" }}>
              <td className="px-3 py-2" style={{ color: "var(--m-text)" }}>
                {row.rollNumber || "—"}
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
                #{row.rank}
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
              label={resultsDownloading ? "Saving…" : "Download CSV (subject-wise)"}
              variant="outline"
              onClick={() => void downloadResultsCsv()}
              loading={resultsDownloading}
            />
            <ResultsTable results={results} />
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
              label={reportDownloading ? "Saving…" : "Download CSV"}
              variant="outline"
              onClick={() => void downloadReportCsv()}
              loading={reportDownloading}
            />
            <TestReportTable report={report} />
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
