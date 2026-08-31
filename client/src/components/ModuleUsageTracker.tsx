import { useModuleUsageTracker } from "@/hooks/use-module-usage-tracker";

/**
 * Mounts the module-wise active-usage tracker exactly once, next to the router.
 *
 * Renders nothing — it only observes the Wouter location plus visibility,
 * focus, idle and logout signals, and reports bounded active time to the
 * backend, which is the sole authority on how much time was actually spent.
 */
export function ModuleUsageTracker() {
  useModuleUsageTracker();
  return null;
}

export default ModuleUsageTracker;
