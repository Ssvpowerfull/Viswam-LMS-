import { useState } from "react";
import { Link } from "wouter";
import { KeyRound, User, ChevronDown, FileText, BarChart3, ClipboardList, ChevronRight, Scan, Trophy } from "lucide-react";
import { ChangePasswordCard } from "@/components/auth/ChangePasswordCard";
import { OttUsagePanel } from "@/components/ott/OttUsagePanel";
import {
  VdPage,
  VdPageHeader,
  VdSurface,
  VdButton,
} from "@/components/desktop/ui/premium";
import { withFromAccount } from "@/lib/account-navigation";

function initials(name?: string): string {
  const n = String(name || "").trim();
  if (!n) return "?";
  const parts = n.split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] || "").concat(parts[1]?.[0] || "").toUpperCase() || n[0].toUpperCase();
}

export function AccountScreenMobile({
  name,
  email,
  roleLabel,
  onLogout,
  showUsage = false,
  ottAudience,
  studentReportsHref,
  myReportsHref,
  omrScannerHref,
  omrResultsHref,
  omrLeaderboardHref,
}: {
  name?: string;
  email?: string;
  roleLabel: string;
  onLogout: () => void;
  /** Show OTT stream/download quota (admin & teacher). */
  showUsage?: boolean;
  ottAudience?: "admin" | "teacher";
  /** Teacher → assigned students' practice & assessment reports. */
  studentReportsHref?: string;
  /** This user's own practice & assessment reports. */
  myReportsHref?: string;
  /** Teacher → scan OMR answer sheets (mobile only — omit on desktop EXE). */
  omrScannerHref?: string;
  /** Subject-wise + class-wise (Test Report) scanned OMR results. */
  omrResultsHref?: string;
  /** OMR toppers and ranks — overall and subject-wise. */
  omrLeaderboardHref?: string;
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [usageOpen, setUsageOpen] = useState(false);

  return (
    <VdPage className="pt-4">
      <VdPageHeader title="Account" size="md" />

      <VdSurface className="mb-4 flex items-center gap-3">
        <div
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-lg font-extrabold"
          style={{ background: "var(--m-accent-muted)", color: "var(--m-accent)" }}
        >
          {initials(name)}
        </div>
        <div className="min-w-0">
          <div className="truncate text-base font-bold" style={{ color: "var(--m-text)" }}>
            {name || "School admin"}
          </div>
          {email ? (
            <div className="truncate text-sm" style={{ color: "var(--m-text-muted)" }}>
              {email}
            </div>
          ) : null}
          <div
            className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold"
            style={{ background: "var(--m-accent-muted)", color: "var(--m-accent)" }}
          >
            <User className="h-3 w-3" />
            {roleLabel}
          </div>
        </div>
      </VdSurface>

      {showUsage && ottAudience ? (
        <VdSurface className="mb-4 overflow-hidden" padding={false}>
          <button
            type="button"
            onClick={() => setUsageOpen((s) => !s)}
            className="flex w-full items-center gap-3 p-4 text-left"
          >
            <div className="flex-1">
              <div className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
                OTT usage
              </div>
              <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                Stream views &amp; download quota
              </div>
            </div>
            <ChevronDown
              className="h-4 w-4 transition-transform"
              style={{
                color: "var(--m-accent)",
                transform: usageOpen ? "rotate(180deg)" : undefined,
              }}
            />
          </button>
          {usageOpen ? (
            <div className="border-t p-4" style={{ borderColor: "var(--m-border)" }}>
              <OttUsagePanel
                audience={ottAudience}
                showSchoolUsers={ottAudience === "admin"}
                compact
              />
            </div>
          ) : null}
        </VdSurface>
      ) : null}

      {studentReportsHref || myReportsHref ? (
        <VdSurface className="mb-4" padding={false}>
          {studentReportsHref ? (
            <Link href={withFromAccount(studentReportsHref)} className="flex w-full items-center gap-3 p-4 text-left">
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ background: "var(--m-accent-muted)" }}
              >
                <FileText className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
              </div>
              <div className="flex-1">
                <div className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
                  Student Reports
                </div>
                <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                  View practice and assessment reports
                </div>
              </div>
              <ChevronRight className="h-4 w-4" style={{ color: "var(--m-accent)" }} />
            </Link>
          ) : null}
          {myReportsHref ? (
            <Link
              href={withFromAccount(myReportsHref)}
              className="flex w-full items-center gap-3 p-4 text-left"
              style={
                studentReportsHref
                  ? { borderTop: "1px solid var(--m-border)" }
                  : undefined
              }
            >
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ background: "var(--m-accent-muted)" }}
              >
                <BarChart3 className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
              </div>
              <div className="flex-1">
                <div className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
                  My Results
                </div>
                <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                  Your practice and assessment scores
                </div>
              </div>
              <ChevronRight className="h-4 w-4" style={{ color: "var(--m-accent)" }} />
            </Link>
          ) : null}
        </VdSurface>
      ) : null}

      {omrScannerHref ? (
        <VdSurface className="mb-4" padding={false}>
          <Link href={withFromAccount(omrScannerHref)} className="flex w-full items-center gap-3 p-4 text-left">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ background: "var(--m-accent-muted)" }}
            >
              <Scan className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
            </div>
            <div className="flex-1">
              <div className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
                OMR & Student List
              </div>
              <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                Published papers for your school — scan sheets on the Teacher mobile app
              </div>
            </div>
            <ChevronRight className="h-4 w-4" style={{ color: "var(--m-accent)" }} />
          </Link>
        </VdSurface>
      ) : null}

      {omrLeaderboardHref ? (
        <VdSurface className="mb-4" padding={false}>
          <Link href={withFromAccount(omrLeaderboardHref)} className="flex w-full items-center gap-3 p-4 text-left">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ background: "var(--m-accent-muted)" }}
            >
              <Trophy className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
            </div>
            <div className="flex-1">
              <div className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
                Leaderboard
              </div>
              <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                Toppers and ranks, overall and subject-wise
              </div>
            </div>
            <ChevronRight className="h-4 w-4" style={{ color: "var(--m-accent)" }} />
          </Link>
        </VdSurface>
      ) : null}

      {omrResultsHref ? (
        <VdSurface className="mb-4" padding={false}>
          <Link href={withFromAccount(omrResultsHref)} className="flex w-full items-center gap-3 p-4 text-left">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ background: "var(--m-accent-muted)" }}
            >
              <ClipboardList className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
            </div>
            <div className="flex-1">
              <div className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
                OMR Results
              </div>
              <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                Subject-wise and class-wise scanned sheet results
              </div>
            </div>
            <ChevronRight className="h-4 w-4" style={{ color: "var(--m-accent)" }} />
          </Link>
        </VdSurface>
      ) : null}

      <VdSurface className="mb-4 overflow-hidden" padding={false}>
        <button
          type="button"
          onClick={() => setShowPassword((s) => !s)}
          className="flex w-full items-center gap-3 p-4 text-left"
        >
          <div
            className="flex h-10 w-10 items-center justify-center rounded-xl"
            style={{ background: "var(--m-accent-muted)" }}
          >
            <KeyRound className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
          </div>
          <div className="flex-1">
            <div className="text-sm font-bold" style={{ color: "var(--m-text)" }}>
              Change password
            </div>
            <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
              Update your account credentials
            </div>
          </div>
          <ChevronDown
            className="h-4 w-4 transition-transform"
            style={{
              color: "var(--m-accent)",
              transform: showPassword ? "rotate(180deg)" : undefined,
            }}
          />
        </button>
        {showPassword ? (
          <div className="border-t p-4" style={{ borderColor: "var(--m-border)" }}>
            <ChangePasswordCard />
          </div>
        ) : null}
      </VdSurface>

      <VdButton
        label="Sign out"
        variant="danger"
        onClick={onLogout}
        className="flex items-center justify-center gap-2"
      />
    </VdPage>
  );
}
