import { motion } from "framer-motion";
import { Check, Loader2, AlertCircle, Circle } from "lucide-react";
import { cn } from "@/lib/utils";

const STAGE_ICONS: Record<string, string> = {
  upload: "📤",
  ocr: "🔍",
  chunking: "🧩",
  embeddings: "🧠",
  indexed: "🗂️",
  ready: "✅",
};

type Stage = {
  stage: string;
  status: string;
  progress: number;
  message?: string;
  completedAt?: string;
};

export function BookPipeline({ pipeline, status }: { pipeline: Stage[]; status?: string }) {
  return (
    <div className="space-y-3">
      {pipeline.map((s, i) => {
        const done = s.status === "done";
        const active = s.status === "active";
        const error = s.status === "error";
        return (
          <motion.div
            key={s.stage}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className={cn(
              "flex items-center gap-4 rounded-[20px] border px-4 py-3",
              done && "border-emerald-200 bg-emerald-50/60",
              active && "border-violet-300 bg-violet-50/80 shadow-md shadow-violet-100",
              error && "border-red-200 bg-red-50",
              !done && !active && !error && "border-slate-200 bg-white",
            )}
          >
            <span className="text-2xl">{STAGE_ICONS[s.stage] || "📘"}</span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold capitalize text-slate-800">
                  {s.stage.replace(/_/g, " ")}
                </p>
                <span className="text-xs text-slate-500">{s.progress}%</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
                <motion.div
                  className={cn("h-full rounded-full", done ? "bg-emerald-500" : active ? "bg-violet-500" : "bg-slate-300")}
                  initial={{ width: 0 }}
                  animate={{ width: `${s.progress}%` }}
                  transition={{ duration: 0.4 }}
                />
              </div>
              {s.message && <p className="mt-1 truncate text-xs text-slate-500">{s.message}</p>}
            </div>
            <div>
              {done && <Check className="h-5 w-5 text-emerald-600" />}
              {active && <Loader2 className="h-5 w-5 animate-spin text-violet-600" />}
              {error && <AlertCircle className="h-5 w-5 text-red-500" />}
              {!done && !active && !error && <Circle className="h-5 w-5 text-slate-300" />}
            </div>
          </motion.div>
        );
      })}
      {status === "ready" && (
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center text-sm font-semibold text-emerald-700"
        >
          Book indexed and ready for AI generation
        </motion.p>
      )}
      {status === "needs_ocr" && (
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="text-center text-sm font-semibold text-orange-700"
        >
          Text extraction failed — re-upload a searchable PDF or TXT, or enable OCR fallback
        </motion.p>
      )}
    </div>
  );
}
