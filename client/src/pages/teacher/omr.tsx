import { useCallback, useEffect, useState } from "react";
import { TeacherOmrRosterUpload } from '@/components/omr/TeacherOmrRosterUpload';
import { useLocation, useSearch } from "wouter";
import { FileSpreadsheet } from "lucide-react";
import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import {
  VdBackBar,
  VdEmptyState,
  VdListRow,
  VdLoading,
  VdPage,
  VdPageHeader,
} from "@/components/desktop/ui/premium";
import { isFromAccountSearch } from "@/lib/account-navigation";
import { usePageTitle } from "@/hooks/use-page-title";
import { teacherListOmrAssessments, type OmrAssessment } from "@/lib/omr-api";

export default function TeacherOmrScannerPage() {
  usePageTitle("OMR Scanner");
  const [, setLocation] = useLocation();
  const fromAccount = isFromAccountSearch(useSearch());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<OmrAssessment[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRows(await teacherListOmrAssessments());
    } catch (e) {
      setRows([]);
      setError(e instanceof Error ? e.message : "Could not load OMR papers");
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
          onBack={() => setLocation(fromAccount ? "/teacher/dashboard?tab=account" : "/teacher/dashboard")}
          label="Back to Account"
        />
        <VdPageHeader
          title="OMR Scanner"
          subtitle="Published papers for your school. Scan answer sheets in the Teacher mobile app."
          size="md"
        />
        <TeacherOmrRosterUpload />
        {loading ? (
          <VdLoading />
        ) : error ? (
          <VdEmptyState icon={FileSpreadsheet} message={error} />
        ) : rows.length === 0 ? (
          <VdEmptyState
            icon={FileSpreadsheet}
            message="No published OMR papers yet. Super Admin must Confirm & Publish a paper, and your school must be licensed for that program."
          />
        ) : (
          <div className="space-y-2">
            {rows.map((a) => (
              <VdListRow
                key={a.id}
                title={a.name}
                subtitle={[a.productName || a.productCode, a.classNumber ? `Class ${a.classNumber}` : null, a.subject]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ))}
          </div>
        )}
      </VdPage>
    </DesktopAppPageShell>
  );
}
