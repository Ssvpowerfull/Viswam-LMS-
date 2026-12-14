import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import {
  VdBackBar,
  VdEmptyState,
  VdListRow,
  VdLoading,
  VdPage,
  VdPageHeader,
} from "@/components/desktop/ui/premium";
import { FileSpreadsheet, Folder } from "lucide-react";
import { isFromAccountSearch } from "@/lib/account-navigation";
import { usePageTitle } from "@/hooks/use-page-title";
import {
  studentListOmrAssessments,
  studentListOmrResults,
  type OmrAssessment,
  type OmrSheetResult,
} from "@/lib/omr-api";
import {
  assessmentsInTestClass,
  classFolderLabel,
  listOmrClassFoldersForTest,
  listOmrTestFoldersFromAssessments,
  type OmrBrowseLevel,
} from "@/lib/omr-browse-folders";

export default function StudentOmrResultsPage() {
  usePageTitle("OMR");
  const [, setLocation] = useLocation();
  const fromAccount = isFromAccountSearch(useSearch());
  const [loading, setLoading] = useState(true);
  const [papers, setPapers] = useState<OmrAssessment[]>([]);
  const [rows, setRows] = useState<OmrSheetResult[]>([]);
  const [browse, setBrowse] = useState<OmrBrowseLevel>({ level: "tests" });

  const [papersError, setPapersError] = useState("");
  const [rowsError, setRowsError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    const [p, r] = await Promise.allSettled([studentListOmrAssessments(), studentListOmrResults()]);
    setPapers(p.status === "fulfilled" ? p.value : []);
    setRows(r.status === "fulfilled" ? r.value : []);
    setPapersError(p.status === "rejected" ? loadErrorMessage(p.reason, "OMR papers") : "");
    setRowsError(r.status === "rejected" ? loadErrorMessage(r.reason, "your OMR results") : "");
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const testFolders = useMemo(() => listOmrTestFoldersFromAssessments(papers), [papers]);
  const classFolders = useMemo(
    () =>
      browse.level === "classes" || browse.level === "items"
        ? listOmrClassFoldersForTest(papers, browse.testName)
        : [],
    [browse, papers],
  );
  const classPapers = useMemo(
    () =>
      browse.level === "items"
        ? assessmentsInTestClass(papers, browse.testName, browse.classNumber)
        : [],
    [browse, papers],
  );

  const accountBack = () => setLocation(fromAccount ? "/profile" : "/dashboard");

  return (
    <DesktopAppPageShell>
      <VdPage className="pt-4">
        <VdBackBar
          onBack={() => {
            if (browse.level === "items") {
              setBrowse({ level: "classes", testName: browse.testName });
              return;
            }
            if (browse.level === "classes") {
              setBrowse({ level: "tests" });
              return;
            }
            accountBack();
          }}
          label={
            browse.level === "items"
              ? "Back to classes"
              : browse.level === "classes"
                ? "Back to tests"
                : "Back"
          }
        />
        <VdPageHeader
          title="OMR"
          subtitle={
            browse.level === "items"
              ? `${browse.testName} · ${classFolderLabel(browse.classNumber)}`
              : browse.level === "classes"
                ? browse.testName
                : "Published papers and your scored sheets"
          }
          size="md"
        />
        {loading ? (
          <VdLoading />
        ) : (
          <div className="space-y-6">
            <section className="space-y-2">
              <h2 className="text-sm font-semibold" style={{ color: "var(--m-text)" }}>
                {browse.level === "tests" ? "Tests" : browse.level === "classes" ? "Classes" : "Published papers"}
              </h2>
              {papersError ? (
                <LoadError message={papersError} onRetry={() => void load()} />
              ) : papers.length === 0 ? (
                <VdEmptyState
                  icon={FileSpreadsheet}
                  message="No published OMR papers for your class and school programs yet. Super Admin must use Confirm & Publish (not Save Draft)."
                />
              ) : browse.level === "tests" ? (
                testFolders.map((folder) => (
                  <VdListRow
                    key={folder.testName}
                    title={folder.testName}
                    subtitle={`${folder.classCount} class${folder.classCount === 1 ? "" : "es"} · ${folder.itemCount} paper${folder.itemCount === 1 ? "" : "s"}`}
                    icon={Folder}
                    onClick={() => setBrowse({ level: "classes", testName: folder.testName })}
                  />
                ))
              ) : browse.level === "classes" ? (
                classFolders.map((folder) => (
                  <VdListRow
                    key={folder.classNumber}
                    title={classFolderLabel(folder.classNumber)}
                    subtitle={`${folder.itemCount} paper${folder.itemCount === 1 ? "" : "s"}`}
                    icon={Folder}
                    onClick={() =>
                      setBrowse({
                        level: "items",
                        testName: browse.testName,
                        classNumber: folder.classNumber,
                      })
                    }
                  />
                ))
              ) : (
                classPapers.map((a) => (
                  <VdListRow
                    key={a.id}
                    title={a.name}
                    subtitle={[
                      a.productName || a.productCode,
                      a.classNumber ? `Class ${a.classNumber}` : null,
                      a.subject,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                ))
              )}
            </section>
            {browse.level === "tests" ? (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold" style={{ color: "var(--m-text)" }}>
                  Your results
                </h2>
                {rowsError ? (
                  <LoadError message={rowsError} onRetry={() => void load()} />
                ) : rows.length === 0 ? (
                  <VdEmptyState
                    icon={FileSpreadsheet}
                    message="When your teacher scans and links your roll number, results will appear here."
                  />
                ) : (
                  rows.map((r) => (
                    <VdListRow
                      key={r.id}
                      title={r.studentName || r.rollNumber || "Sheet"}
                      subtitle={[
                        r.rollNumber,
                        r.percentage != null ? `${Math.round(r.percentage * 10) / 10}%` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    />
                  ))
                )}
              </section>
            ) : null}
          </div>
        )}
      </VdPage>
    </DesktopAppPageShell>
  );
}
