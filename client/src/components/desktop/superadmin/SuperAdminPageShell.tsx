import type { ReactNode } from "react";
import { ViswamLogo } from "@/components/brand/ViswamLogo";
import { SuperAdminBackBar } from "./ui";

type Props = {
  title: string;
  subtitle?: string;
  badge?: string;
  children: ReactNode;
  showBack?: boolean;
  onBack?: () => void;
};

/** Web port of mobile SuperAdminPageShell — back bar, logo, badge, title. */
export function SuperAdminPageShell({
  title,
  subtitle,
  badge = "Super Admin",
  children,
  showBack = true,
  onBack,
}: Props) {
  return (
    <div className="vd-content mx-auto w-full max-w-[1280px] px-4 pb-24 pt-2 sm:px-6">
      {showBack && onBack ? <SuperAdminBackBar onBack={onBack} /> : null}

      <div className="mb-4">
        <ViswamLogo variant="dark" size="md" showCompany={false} className="mb-3" />
        {badge ? (
          <span
            className="inline-flex items-center rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide"
            style={{ background: "var(--m-accent-muted)", color: "var(--m-accent)" }}
          >
            {badge}
          </span>
        ) : null}
        <h1 className="mt-2 text-[28px] font-extrabold leading-tight" style={{ color: "var(--m-text)" }}>
          {title}
        </h1>
        {subtitle ? (
          <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--m-text-muted)" }}>
            {subtitle}
          </p>
        ) : null}
      </div>

      {children}
    </div>
  );
}
