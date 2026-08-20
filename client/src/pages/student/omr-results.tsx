import { useCallback, useEffect, useState } from "react";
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
import { FileSpreadsheet } from "lucide-react";
import { isFromAccountSearch } from "@/lib/account-navigation";
import { usePageTitle } from "@/hooks/use-page-title";
import {
  studentListOmrAssessments,
  studentListOmrResults,
  type OmrAssessment,
  type OmrSheetResult,
} from "@/lib/omr-api";

export default function StudentOmrResultsPage() {
  usePageTitle("OMR");
  const [, setLocation] = useLocation();
  const fromAccount = isFromAccountSearch(useSearch());
  const [loading, setLoading] = useState(true);
  const [papers, setPapers] = useState<OmrAssessment[]>([]);
  const [rows, setRows] = useState<OmrSheetResult[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextPapers, nextRows] = await Promise.all([
        studentListOmrAssessments().catch(() => [] as OmrAssessment[]),
        studentListOmrResults().catch(() => [] as OmrSheetResult[]),
      ]);
      setPapers(nextPapers);
      setRows(nextRows);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <DesktopAppPageShell>
      <VdPage className="pt-4">
        <VdBackBar
          onBack={() => setLocation(fromAccount ? "/profile" : "/dashboard")}
          label="Back"
        />
        <VdPageHeader title="OMR" subtitle="Published papers and your scored sheets" size="md" />
        {loading ? (
          <VdLoading />
        ) : (
          <div className="space-y-6">
            <section className="space-y-2">
              <h2 className="text-sm font-semibold" style={{ color: "var(--m-text)" }}>
                Published papers
              </h2>
              {papers.length === 0 ? (
                <VdEmptyState
                  icon={FileSpreadsheet}
                  message="No published OMR papers for your class and school programs yet. Super Admin must use Confirm & Publish (not Save Draft)."
                />
              ) : (
                papers.map((a) => (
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
            <section className="space-y-2">
              <h2 className="text-sm font-semibold" style={{ color: "var(--m-text)" }}>
                Your results
              </h2>
              {rows.length === 0 ? (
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
          </div>
        )}
      </VdPage>
    </DesktopAppPageShell>
  );
}
