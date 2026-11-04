import { omrStudentLabel } from '@/lib/omr-api';
import { OmrSchoolRanks } from './OmrSchoolRanks';
import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, FileSpreadsheet, Folder, Trophy } from "lucide-react";
import {
  adminGetOmrLeaderboard,
  adminListOmrAssessments,
  omrLeaderboardCsvFilename,
  omrLeaderboardToCsv,
  studentGetOmrLeaderboard,
  studentListOmrAssessments,
  teacherGetOmrLeaderboard,
  teacherListOmrAssessments,
  type OmrAssessment,
  type OmrLeaderboard,
  type OmrLeaderboardEntry,
  type OmrLeaderboardSection,
} from "@/lib/omr-api";
import {
  assessmentsInTestClass,
  classFolderLabel,
  listOmrClassFoldersForTest,
  listOmrTestFoldersFromAssessments,
  type OmrBrowseLevel,
} from "@/lib/omr-browse-folders";
import { downloadTextFile } from "@/lib/download-text-file";
import { useToast } from "@/hooks/use-toast";
import {
  VdBackBar,
  VdEmptyState,
  VdListRow,
  VdLoading,
  VdPage,
  VdPageHeader,
  VdSegmentTabs,
  VdSurface,
} from "@/components/desktop/ui/premium";

type Audience = "admin" | "teacher" | "student";

const AUDIENCE_API = {
  admin: {
    listAssessments: adminListOmrAssessments,
    getLeaderboard: adminGetOmrLeaderboard,
  },
  teacher: {
    listAssessments: teacherListOmrAssessments,
    getLeaderboard: teacherGetOmrLeaderboard,
  },
  student: {
    listAssessments: studentListOmrAssessments,
    getLeaderboard: studentGetOmrLeaderboard,
  },
} as const;

function formatPct(n?: number) {
  if (n == null || Number.isNaN(n)) return "—";
  return `${Math.round(n * 10) / 10}%`;
}

function medalFor(rank: number): string | null {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return null;
}

function nameOf(entry: Pick<OmrLeaderboardEntry, "studentName" | "rollNumber">): string {
  return omrStudentLabel(entry);
}

function schoolOf(entry: Pick<OmrLeaderboardEntry, "schoolName">, fallback?: string | null) {
  return String(entry.schoolName || fallback || "").trim() || null;
}

function TopperCard({
  topper,
  schoolFallback,
}: {
  topper: OmrLeaderboardEntry | null;
  schoolFallback?: string | null;
}) {
  if (!topper) return null;
  const school = schoolOf(topper, schoolFallback);
  return (
    <VdSurface className="mb-4 border-amber-400/40 text-center">
      <p className="text-xs font-extrabold tracking-wide" style={{ color: "#D4A017" }}>
        TOPPER
      </p>
      <p className="mt-1 text-lg font-extrabold" style={{ color: "var(--m-text)" }}>
        {nameOf(topper)}
      </p>
      <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
        {[
          school,
          topper.classNumber ? `Class ${topper.classNumber}` : null,
          topper.section ? `Sec ${topper.section}` : null,
        ]
          .filter(Boolean)
          .join(" · ") || "—"}
      </p>
      <p className="mt-2 text-sm font-bold" style={{ color: "var(--m-accent)" }}>
        {topper.marksObtained}/{topper.totalMarks} · {formatPct(topper.percentage)}
      </p>
    </VdSurface>
  );
}

function LeaderboardRows({
  section,
  schoolFallback,
}: {
  section: OmrLeaderboardSection;
  schoolFallback?: string | null;
}) {
  if (!section.entries.length) {
    return (
      <VdEmptyState icon={Trophy} message="Leaderboard will appear after sheets are scanned and processed." />
    );
  }
  return (
    <div className="space-y-2">
      <TopperCard topper={section.topper} schoolFallback={schoolFallback} />
      {section.entries.map((entry) => {
        const medal = medalFor(entry.rank);
        const title = `${nameOf(entry)}${entry.isMe ? " (You)" : ""}`;
        const subtitle = [
          schoolOf(entry, schoolFallback),
          entry.classNumber ? `Class ${entry.classNumber}` : null,
          entry.section ? `Sec ${entry.section}` : null,
          entry.stateRankReleased === false && entry.rankState == null
            ? 'State rank not released'
            : `State #${entry.rankState ?? '—'} (${entry.state || 'State not set'})`,
          entry.nationalRankReleased === false && entry.rankNational == null
            ? 'National rank not released'
            : `National #${entry.rankNational ?? '—'}`,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <VdListRow
            key={entry.sheetId}
            title={title}
            subtitle={subtitle || undefined}
            active={entry.isMe}
            trailing={
              <div className="text-right">
                <div className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
                  {formatPct(entry.percentage)}
                </div>
                <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                  {medal ? `${medal} ` : `#${entry.rank} · `}
                  {entry.marksObtained}/{entry.totalMarks}
                </div>
              </div>
            }
          />
        );
      })}
    </div>
  );
}

function LeaderboardBody({ leaderboard }: { leaderboard: OmrLeaderboard }) {
  const bySubject = leaderboard.bySubject ?? [];
  const overall = leaderboard.overall ?? { topper: null, entries: [] };
  const tabs = useMemo(() => ["Overall", ...bySubject.map((s) => s.subject)], [bySubject]);
  const [tab, setTab] = useState(0);
  const section = tab === 0 ? overall : bySubject[tab - 1] ?? overall;

  return (
    <div className="space-y-4">
      {tabs.length > 1 ? (
        <VdSegmentTabs
          tabs={tabs.map((label) => ({ id: label, label }))}
          active={tabs[tab]}
          onChange={(id) => setTab(Math.max(0, tabs.indexOf(id)))}
        />
      ) : null}
      <LeaderboardRows section={section} schoolFallback={leaderboard.schoolName} />
      <OmrSchoolRanks schools={leaderboard.schools} />
    </div>
  );
}

export function OmrLeaderboardHub({
  audience,
  title = "Leaderboard",
  onBack,
}: {
  audience: Audience;
  title?: string;
  onBack: () => void;
}) {
  const api = AUDIENCE_API[audience];
  const [assessments, setAssessments] = useState<OmrAssessment[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selected, setSelected] = useState<OmrAssessment | null>(null);
  const [leaderboard, setLeaderboard] = useState<OmrLeaderboard | null>(null);
  const [loadingBoard, setLoadingBoard] = useState(false);
  const [error, setError] = useState("");
  const [browse, setBrowse] = useState<OmrBrowseLevel>({ level: "tests" });
  const [csvDownloading, setCsvDownloading] = useState(false);
  const { toast } = useToast();
  const canDownloadCsv = audience === "admin" || audience === "teacher";

  const testFolders = useMemo(() => listOmrTestFoldersFromAssessments(assessments), [assessments]);
  const classFolders = useMemo(
    () =>
      browse.level === "classes" || browse.level === "items"
        ? listOmrClassFoldersForTest(assessments, browse.testName)
        : [],
    [assessments, browse],
  );
  const classAssessments = useMemo(
    () =>
      browse.level === "items"
        ? assessmentsInTestClass(assessments, browse.testName, browse.classNumber)
        : [],
    [assessments, browse],
  );

  const loadAssessments = useCallback(async () => {
    setLoadingList(true);
    setError("");
    try {
      const rows = await api.listAssessments();
      setAssessments(rows);
    } catch (e) {
      setAssessments([]);
      setError(e instanceof Error ? e.message : "Failed to load assessments");
    } finally {
      setLoadingList(false);
    }
  }, [api]);

  useEffect(() => {
    void loadAssessments();
  }, [loadAssessments]);

  const openLeaderboard = async (row: OmrAssessment) => {
    setSelected(row);
    setLeaderboard(null);
    setLoadingBoard(true);
    setError("");
    try {
      setLeaderboard(await api.getLeaderboard(row.id));
    } catch (e) {
      setLeaderboard(null);
      setError(e instanceof Error ? e.message : "Failed to load leaderboard");
    } finally {
      setLoadingBoard(false);
    }
  };

  if (selected) {
    return (
      <VdPage className="pt-2">
        <VdBackBar
          label="Back to papers"
          onBack={() => {
            setSelected(null);
            setLeaderboard(null);
            setError("");
          }}
        />
        <VdPageHeader
          title={selected.name || "Assessment"}
          subtitle={leaderboard?.schoolName ? `${title} · ${leaderboard.schoolName}` : title}
          size="md"
        />
        {loadingBoard ? (
          <VdLoading />
        ) : error ? (
          <VdEmptyState icon={Trophy} message={error} />
        ) : leaderboard ? (
          <div className="space-y-4">
            {canDownloadCsv ? (
              <button
                type="button"
                disabled={csvDownloading}
                onClick={() => {
                  void (async () => {
                    setCsvDownloading(true);
                    try {
                      const saved = await downloadTextFile(
                        omrLeaderboardCsvFilename(leaderboard),
                        `\uFEFF${omrLeaderboardToCsv(leaderboard)}`,
                      );
                      if (!saved.ok && !saved.cancelled) {
                        toast({
                          title: "CSV download failed",
                          description: saved.message || "Could not save the leaderboard CSV",
                          variant: "destructive",
                        });
                      }
                    } finally {
                      setCsvDownloading(false);
                    }
                  })();
                }}
                className="vd-btn vd-btn--accent flex w-full items-center justify-center gap-2"
              >
                <Download className="h-4 w-4 shrink-0" />
                {csvDownloading ? "Saving…" : "Download CSV"}
              </button>
            ) : null}
            <LeaderboardBody leaderboard={leaderboard} />
          </div>
        ) : (
          <VdEmptyState icon={Trophy} message="No leaderboard data for this assessment." />
        )}
      </VdPage>
    );
  }

  return (
    <VdPage className="pt-2">
      <VdBackBar
        label={
          browse.level === "items"
            ? "Back to classes"
            : browse.level === "classes"
              ? "Back to tests"
              : "Account"
        }
        onBack={() => {
          if (browse.level === "items") {
            setBrowse({ level: "classes", testName: browse.testName });
            return;
          }
          if (browse.level === "classes") {
            setBrowse({ level: "tests" });
            return;
          }
          onBack();
        }}
      />
      <VdPageHeader
        title={title}
        subtitle={
          browse.level === "items"
            ? `${browse.testName} · ${classFolderLabel(browse.classNumber)}`
            : browse.level === "classes"
              ? browse.testName
              : "Toppers and ranks — choose a test"
        }
        size="md"
      />
      {loadingList ? (
        <VdLoading />
      ) : error ? (
        <VdEmptyState icon={FileSpreadsheet} message={error} />
      ) : assessments.length === 0 ? (
        <VdEmptyState
          icon={Trophy}
          message="Leaderboards appear for OMR assessments published to your school."
        />
      ) : browse.level === "tests" ? (
        <div className="space-y-2">
          {testFolders.map((folder) => (
            <VdListRow
              key={folder.testName}
              title={folder.testName}
              subtitle={`${folder.classCount} class${folder.classCount === 1 ? "" : "es"} · ${folder.itemCount} paper${folder.itemCount === 1 ? "" : "s"}`}
              icon={Folder}
              onClick={() => setBrowse({ level: "classes", testName: folder.testName })}
            />
          ))}
        </div>
      ) : browse.level === "classes" ? (
        <div className="space-y-2">
          {classFolders.map((folder) => (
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
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {classAssessments.map((row) => (
            <VdListRow
              key={row.id}
              title={row.name}
              subtitle={[
                row.classNumber ? `Class ${row.classNumber}` : null,
                row.subject || null,
                row.examDate ? new Date(row.examDate).toLocaleDateString("en-IN") : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              onClick={() => void openLeaderboard(row)}
            />
          ))}
        </div>
      )}
    </VdPage>
  );
}
