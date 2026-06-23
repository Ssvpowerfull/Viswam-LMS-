import type { ReactNode } from "react";
import { ViswamLogo } from "@/components/brand/ViswamLogo";
import { COMPANY_NAME, PRODUCT_TAGLINE } from "@/lib/brand";
import { resolveDesktopDark } from "@/lib/desktop-app-shell";

/** Mobile-style centered login for the Windows desktop (.exe) shell. */
export function AuthDesktopLayout({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const dark = resolveDesktopDark();

  return (
    <div className="viswam-desktop-auth-shell flex min-h-screen flex-col items-center justify-center px-6 py-10">
      <div className="mb-8 flex flex-col items-center text-center">
        <ViswamLogo variant={dark ? "light" : "dark"} size="2xl" showCompany={false} className="mb-4" />
        <p className="desktop-auth-tagline max-w-sm text-xs font-semibold uppercase tracking-wide">
          {PRODUCT_TAGLINE}
        </p>
      </div>

      <div className="viswam-desktop-auth w-full max-w-md rounded-2xl border p-6 sm:p-8">
        <div className="mb-6 text-center">
          <h1 className="text-2xl font-extrabold">{title}</h1>
          <p className="desktop-auth-muted mt-1.5 text-sm">{description}</p>
        </div>
        {children}
      </div>

      {footer ? <div className="desktop-auth-muted mt-6 text-center">{footer}</div> : null}

      <p className="desktop-auth-muted mt-10 text-center text-[11px]">
        © {new Date().getFullYear()} {COMPANY_NAME}
      </p>
    </div>
  );
}
