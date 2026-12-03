import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { useLocation } from "wouter";
import { fetchAuthUser } from "@/lib/auth-session";
import { getUser } from "@/lib/auth-utils";
import { schoolHasOmrAccess } from "@/lib/product-access";

type PortalUser = { role?: string; productCodes?: string[] | null };

function omrHome(role?: string): string {
  if (role === "teacher") return "/teacher/dashboard";
  if (role === "admin") return "/admin/dashboard";
  return "/dashboard";
}

/** Sends EEL-only schools away from OMR screens. */
export function OmrAccessGate({ children }: { children: ReactNode }) {
  const [, setLocation] = useLocation();
  const [allowed, setAllowed] = useState<boolean | null>(() => {
    const stored = getUser() as PortalUser | null;
    if (!stored?.productCodes?.length) return null;
    return schoolHasOmrAccess(stored);
  });

  useEffect(() => {
    let cancelled = false;
    void fetchAuthUser().then((user) => {
      if (cancelled) return;
      const row = (user || getUser()) as PortalUser | null;
      const ok = schoolHasOmrAccess(row);
      setAllowed(ok);
      if (!ok) setLocation(omrHome(row?.role));
    });
    return () => {
      cancelled = true;
    };
  }, [setLocation]);

  if (allowed !== true) return null;
  return <>{children}</>;
}

export function withOmrAccess<P extends object>(Page: ComponentType<P>) {
  return function OmrGuardedPage(props: P) {
    return (
      <OmrAccessGate>
        <Page {...props} />
      </OmrAccessGate>
    );
  };
}
