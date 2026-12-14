import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  BookOpen,
  Sparkles,
  Layers,
  HardDrive,
  Coins,
  Zap,
  Clock,
  Activity,
} from "lucide-react";
import { aiStudioApi } from "@/lib/ai-content-studio-api";
import { SuperAdminStatCard } from "@/components/super-admin/premium/SuperAdminStatCard";
import { StudioHeroArt } from "./illustrations";
import { AiStudioTools } from "./AiStudioTools";

function formatMs(ms: number) {
  if (!ms) return "—";
  if (ms < 60000) return `${Math.round(ms / 1000)}s`;
  return `${(ms / 60000).toFixed(1)}m`;
}

export function AiStudioDashboard({ onGenerate }: { onGenerate: (toolId?: string) => void }) {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["ai-studio-dashboard"],
    queryFn: () => aiStudioApi.dashboard(),
    refetchInterval: 30000,
  });

  const stats = data || {
    booksIndexed: 0,
    generationJobs: 0,
    recordsGenerated: 0,
    variantsCreated: 0,
    storageUsedMb: 0,
    generationCostUsd: 0,
    tokenUsage: 0,
    averageGenerationTimeMs: 0,
    recentActivity: [],
  };

  return (
    <div className="space-y-8">
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative overflow-hidden rounded-[24px] border border-violet-100 bg-gradient-to-br from-white via-violet-50/40 to-sky-50/50 p-6 sm:p-10"
      >
        <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-violet-600">AI Content Studio</p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
              Generate curriculum-aligned learning experiences
            </h1>
            <p className="mt-3 text-base text-slate-600">
              Transform textbook knowledge into book-grounded content — concept explainers, practice Q&A,
              chapter summaries, and key point extracts. Saved permanently for learners.
            </p>
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              onClick={() => onGenerate()}
              className="mt-6 inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-200"
            >
              <Sparkles className="h-4 w-4" />
              Start generation wizard
            </motion.button>
          </div>
          <StudioHeroArt className="mx-auto h-44 w-44 shrink-0 lg:mx-0" />
        </div>
      </motion.section>

      {isError && !data ? (
        <LoadError message={loadErrorMessage(error, "AI Studio statistics")} onRetry={() => void refetch()} />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SuperAdminStatCard label="Books indexed" value={isLoading ? "…" : isError && !data ? "—" : stats.booksIndexed} icon={BookOpen} accent="sky" />
        <SuperAdminStatCard label="Generation jobs" value={isLoading ? "…" : isError && !data ? "—" : stats.generationJobs} icon={Activity} accent="emerald" />
        <SuperAdminStatCard label="Records generated" value={isLoading ? "…" : isError && !data ? "—" : stats.recordsGenerated} icon={Layers} accent="navy" />
        <SuperAdminStatCard label="Variants created" value={isLoading ? "…" : isError && !data ? "—" : stats.variantsCreated} icon={Sparkles} accent="gold" />
        <SuperAdminStatCard label="Storage used" value={isLoading ? "…" : isError && !data ? "—" : `${stats.storageUsedMb} MB`} icon={HardDrive} accent="sky" />
        <SuperAdminStatCard label="Generation cost" value={isLoading ? "…" : isError && !data ? "—" : `$${stats.generationCostUsd}`} icon={Coins} accent="gold" />
        <SuperAdminStatCard label="Token usage" value={isLoading ? "…" : isError && !data ? "—" : stats.tokenUsage.toLocaleString()} icon={Zap} accent="emerald" />
        <SuperAdminStatCard
          label="Avg generation time"
          value={isLoading ? "…" : isError && !data ? "—" : formatMs(stats.averageGenerationTimeMs)}
          icon={Clock}
          accent="navy"
        />
      </div>

      <section className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">AI generation tools</h2>
            <p className="mt-1 text-sm text-slate-500">Book-grounded tools for curriculum-aligned content.</p>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            onClick={() => onGenerate()}
            className="text-sm font-semibold text-violet-700 hover:text-violet-900"
          >
            Open wizard →
          </motion.button>
        </div>
        <AiStudioTools compact onSelectTool={onGenerate} />
      </section>

      <section className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-slate-900">Recent activity</h2>
        <div className="mt-4 space-y-3">
          {!(isError && !data) && (stats.recentActivity || []).length === 0 && (
            <p className="text-sm text-slate-500">No generations yet. Index a book and create your first record.</p>
          )}
          {(stats.recentActivity || []).map((item, i) => (
            <motion.div
              key={item._id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.04 }}
              className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 px-4 py-3"
            >
              <div>
                <p className="font-medium text-slate-900">{item.title}</p>
                <p className="text-xs text-slate-500">
                  {item.toolName} · {item.subject} · Variant {item.variant}
                </p>
              </div>
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                {item.status}
              </span>
            </motion.div>
          ))}
        </div>
      </section>
    </div>
  );
}
