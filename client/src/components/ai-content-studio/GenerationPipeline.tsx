import { motion } from "framer-motion";
import { Check, Loader2, Circle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AiGenerationJob } from "@/lib/ai-content-studio-api";

export function GenerationPipeline({ job }: { job: AiGenerationJob }) {
  return (
    <div className="mx-auto max-w-lg space-y-2">
      {job.steps?.map((step, i) => {
        const done = step.status === "done";
        const active = step.status === "active";
        return (
          <motion.div
            key={step.step}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.08 }}
            className={cn(
              "flex items-center gap-3 rounded-2xl px-4 py-3",
              active && "bg-violet-50",
              done && "opacity-80",
            )}
          >
            {done ? (
              <Check className="h-4 w-4 shrink-0 text-emerald-600" />
            ) : active ? (
              <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-600" />
            ) : (
              <Circle className="h-4 w-4 shrink-0 text-slate-300" />
            )}
            <span className={cn("text-sm", active ? "font-medium text-violet-900" : "text-slate-600")}>
              {step.label || step.step}
            </span>
          </motion.div>
        );
      })}
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-teal-400"
          animate={{ width: `${job.progress || 0}%` }}
          transition={{ duration: 0.5 }}
        />
      </div>
      <p className="text-center text-xs text-slate-500">{job.progress || 0}% complete</p>
    </div>
  );
}
