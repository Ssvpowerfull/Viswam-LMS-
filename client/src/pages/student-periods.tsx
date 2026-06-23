import { DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { StudentPeriodsPanel } from "@/components/student/StudentPeriodsPanel";

/** Dedicated periods screen — matches mobile Periods tab (desktop app). */
export default function StudentPeriodsPage() {
  return (
    <DesktopAppPageShell>
      <div className="mx-auto max-w-3xl px-4 py-6">
        <StudentPeriodsPanel />
      </div>
    </DesktopAppPageShell>
  );
}
