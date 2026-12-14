import { Button } from "@/components/ui/button";
import { loadErrorParts } from "@/lib/http-error";

/** Text colour follows the page so the card reads on light and dark screens. Shown instead of an empty state when data failed to load, so an outage never looks like "No … yet". */
export function LoadError({
  message = "Could not load this. Check your connection and try again.",
  onRetry,
  className = "",
}: {
  message?: string;
  onRetry?: () => void;
  className?: string;
}) {
  const { title, hint } = loadErrorParts(message);
  return (
    <div role="alert" className={`text-center py-12 px-4 ${className}`}>
      <h3 className="text-xl sm:text-2xl font-bold mb-3 [color:inherit]">{title}</h3>
      <p className="opacity-75 text-base sm:text-lg mb-4">{hint}</p>
      {onRetry ? (
        <Button type="button" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      ) : null}
    </div>
  );
}
