import { Check, AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type GroundingBadgeProps = {
  bookTextUsed?: boolean;
  ragChunkCount?: number;
  className?: string;
  showChunkCount?: boolean;
};

export function GroundingBadge({
  bookTextUsed,
  ragChunkCount,
  className,
  showChunkCount = true,
}: GroundingBadgeProps) {
  const grounded = bookTextUsed === true;

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <Badge variant={grounded ? "success" : "warning"} className="gap-1">
        {grounded ? <Check className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
        {grounded ? "Book-grounded" : "Not grounded"}
      </Badge>
      {showChunkCount && ragChunkCount != null && (
        <span className="text-xs font-medium text-slate-500">
          {ragChunkCount} chunk{ragChunkCount === 1 ? "" : "s"} used
        </span>
      )}
    </div>
  );
}
