import { useState } from "react";
import { Moon, Sun, Monitor, KeyRound, User, ChevronDown } from "lucide-react";
import { ChangePasswordCard } from "@/components/auth/ChangePasswordCard";
import { OttUsagePanel } from "@/components/ott/OttUsagePanel";
import {
  getDesktopAppearance,
  isSuperAdminDesktopRole,
  setDesktopAppearance,
  type DesktopAppearance,
} from "@/lib/desktop-app-shell";
import {
  VdPage,
  VdPageHeader,
  VdSurface,
  VdButton,
} from "@/components/desktop/ui/premium";

function initials(name?: string): string {
  const n = String(name || "").trim();
  if (!n) return "?";
  const parts = n.split(/\s+/).filter(Boolean);
  return (parts[0]?.[0] || "").concat(parts[1]?.[0] || "").toUpperCase() || n[0].toUpperCase();
}

const APPEARANCE_OPTIONS: { id: DesktopAppearance; label: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
];

export function AccountScreenMobile({
  name,
  email,
  roleLabel,
  onLogout,
  showUsage = false,
  ottAudience,
}: {
  name?: string;
  email?: string;
  roleLabel: string;
  onLogout: () => void;
  /** Show OTT stream/download quota (admin & teacher). */
  showUsage?: boolean;
  ottAudience?: "admin" | "teacher";
}) {
  const showAppearance = !isSuperAdminDesktopRole();
  const [appearance, setAppearance] = useState<DesktopAppearance>(getDesktopAppearance());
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

      {showAppearance ? (
        <VdSurface className="mb-4">
          <div className="mb-3 text-sm font-bold" style={{ color: "var(--m-text)" }}>
            Appearance
          </div>
          <div className="grid grid-cols-3 gap-2">
            {APPEARANCE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = appearance === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAppearance(opt.id);
                    setDesktopAppearance(opt.id);
                  }}
                  className="vd-pressable flex flex-col items-center gap-1.5 rounded-xl border py-3 text-xs font-bold transition-colors"
                  style={{
                    background: active ? "var(--m-accent-muted)" : "transparent",
                    borderColor: active ? "var(--m-accent)" : "var(--m-border)",
                    color: active ? "var(--m-accent)" : "var(--m-text-muted)",
                  }}
                >
                  <Icon className="h-5 w-5" />
                  {opt.label}
                </button>
              );
            })}
          </div>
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
