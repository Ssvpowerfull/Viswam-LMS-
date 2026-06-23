import { isDesktopApp } from "@/lib/is-desktop-app";
import { isDesktopOttAvailable } from "@/lib/desktop-ott-offline";
import { StudentOttPanel } from "@/components/student/StudentOttPanel";
import { OttMobileOnlyGate } from "@/components/viswam-ott/OttMobileOnlyGate";

/** Student OTT route — full features in desktop EXE; web shows in-app gate. */
export function OttDesktopStudentPage() {
  if (isDesktopApp() || isDesktopOttAvailable()) {
    return <StudentOttPanel />;
  }
  return <OttMobileOnlyGate />;
}
