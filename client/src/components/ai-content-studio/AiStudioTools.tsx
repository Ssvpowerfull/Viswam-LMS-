import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Sparkles, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { aiStudioApi, type AiStudioTool } from "@/lib/ai-content-studio-api";
import { ToolIllustration } from "./illustrations";
import { filterActiveTools, toolSelectTheme } from "./activeTools";
import { cn } from "@/lib/utils";

type AiStudioToolsProps = {
  onSelectTool?: (toolId: string) => void;
  selectedToolId?: string;
  compact?: boolean;
};

export function AiStudioTools({ onSelectTool, selectedToolId, compact }: AiStudioToolsProps) {
  const { data: meta, isLoading, isError } = useQuery({
    queryKey: ["ai-studio-meta"],
    queryFn: () => aiStudioApi.meta(),
  });

  const tools: AiStudioTool[] = filterActiveTools(meta?.tools || []);

  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading AI tools…</p>;
  }

  if (isError) {
    return <p className="text-sm text-red-600">Could not load tools. Check that the backend is running.</p>;
  }

  if (!tools.length) {
    return <p className="text-sm text-slate-500">No generation tools are configured.</p>;
  }

  return (
    <div className={cn("grid gap-4", compact ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-4")}>
      {tools.map((t, i) => {
        const selected = selectedToolId === t.id;
        const theme = toolSelectTheme(t.id);
        return (
          <motion.article
            key={t.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            whileHover={{ y: -4 }}
            className={cn(
              "relative flex flex-col rounded-[24px] border bg-white p-5 shadow-sm transition",
              selected ? theme.selectedCard : "border-slate-200",
            )}
          >
            {selected ? (
              <span className={cn("absolute right-4 top-4 flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white", theme.badge)}>
                <CheckCircle2 className="h-3 w-3" />
                Selected
              </span>
            ) : null}
            <ToolIllustration name={t.illustration} className="h-14 w-14" />
            <h3 className="mt-3 text-base font-bold text-slate-900">{t.name}</h3>
            <p className="mt-1 flex-1 text-xs leading-relaxed text-slate-500">{t.description}</p>
            <p className="mt-2 text-xs font-medium text-violet-700">
              ~{t.estimatedMinutes} min · {t.sectionsCount} sections
            </p>
            {t.examples?.length ? (
              <p className="mt-1 text-xs text-slate-400">
                e.g. {t.examples.slice(0, 2).join(", ")}
              </p>
            ) : null}
            {onSelectTool && (
              <Button
                type="button"
                size="sm"
                className="mt-4 w-full rounded-xl"
                variant={selected ? "default" : "outline"}
                onClick={() => onSelectTool(t.id)}
              >
                <Sparkles className="mr-2 h-3.5 w-3.5" />
                {selected ? "Selected" : "Use this tool"}
              </Button>
            )}
          </motion.article>
        );
      })}
    </div>
  );
}
