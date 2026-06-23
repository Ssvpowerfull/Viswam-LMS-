import { Component, type ReactNode } from "react";
import { usePageTitle } from "@/hooks/use-page-title";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { OttDesktopStudentPage } from "@/components/ott/OttDesktopStudentPage";

class OttRouteErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          className="flex min-h-[50vh] flex-col items-center justify-center px-6 py-16 text-center"
          style={{ color: "var(--m-text, #1a2332)" }}
        >
          <p className="text-lg font-bold">Could not open OTT</p>
          <p className="mt-2 max-w-md text-sm opacity-80">{this.state.error.message}</p>
          <button
            type="button"
            className="mt-6 rounded-xl px-5 py-2.5 text-sm font-bold text-white"
            style={{ background: "var(--m-primary, #1a3557)" }}
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function EduOTT() {
  usePageTitle("OTT");
  const desktop = isDesktopApp();

  return (
    <OttRouteErrorBoundary>
      <div
        className={desktop ? "min-h-screen pb-20" : undefined}
        style={desktop ? { background: "var(--m-bg, #f5f3ee)" } : undefined}
      >
        <OttDesktopStudentPage />
      </div>
    </OttRouteErrorBoundary>
  );
}
