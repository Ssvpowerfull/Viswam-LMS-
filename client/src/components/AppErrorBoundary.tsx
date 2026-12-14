import { Component, type ReactNode } from "react";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";

class Boundary extends Component<{ children: ReactNode; resetKey: string }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidUpdate(prev: { resetKey: string }) {
    if (this.state.failed && prev.resetKey !== this.props.resetKey) this.setState({ failed: false });
  }

  componentDidCatch(error: unknown) {
    console.error("Page crashed:", error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // Text colour follows the page, like LoadError, so it reads on light and dark screens.
    return (
      <div role="alert" className="flex min-h-[50vh] flex-col items-center justify-center px-6 py-16 text-center">
        <h2 className="text-xl sm:text-2xl font-bold mb-3 [color:inherit]">This page couldn't be shown</h2>
        <p className="opacity-75 text-base sm:text-lg mb-4 max-w-md">
          Something went wrong while opening it. Reloading usually fixes this.
        </p>
        <Button type="button" variant="outline" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </div>
    );
  }
}

/** Last-resort guard for the whole web app (F-3): a crash or a failed page download shows a Reload card, not a blank page. Opening another page clears it. */
export function AppErrorBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  return <Boundary resetKey={location}>{children}</Boundary>;
}
