import { useState } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  Wand2,
  History,
  Settings,
  FileCode2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { AiStudioDashboard } from "./AiStudioDashboard";
import { TextbookUploadForm } from "./TextbookUploadForm";
import { AiStudioWizard } from "./AiStudioWizard";
import { AiStudioHistory } from "./AiStudioHistory";
import { AiStudioSettingsPanel } from "./AiStudioSettings";
import { AiStudioPromptsPanel } from "./AiStudioPrompts";

type Tab = "dashboard" | "generate" | "history" | "settings" | "prompts";

const TABS: { id: Tab; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "generate", label: "Generate", icon: Wand2 },
  { id: "history", label: "History", icon: History },
  { id: "settings", label: "API Keys", icon: Settings },
  { id: "prompts", label: "Prompts", icon: FileCode2 },
];

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 15000, retry: 1 } },
});

function AiContentStudioInner() {
  const [tab, setTab] = useState<Tab>("dashboard");
  const queryClient = useQueryClient();

  return (
    <div className="sa-premium-scope mx-auto w-full max-w-[1600px] space-y-6 pb-12">
      <nav className="flex flex-wrap gap-2 rounded-[24px] border border-slate-200 bg-white p-2 shadow-sm">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold transition",
                active
                  ? "bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md"
                  : "text-slate-600 hover:bg-slate-50",
              )}
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </button>
          );
        })}
      </nav>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2 }}
        >
          {tab === "dashboard" && (
            <>
              <TextbookUploadForm
                className="mb-6"
                onUploaded={() => queryClient.invalidateQueries({ queryKey: ["ai-studio-books"] })}
              />
              <AiStudioDashboard onGenerate={() => setTab("generate")} />
            </>
          )}
          {tab === "generate" && (
            <div className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-xl font-bold text-slate-900">Generation wizard</h2>
              <AiStudioWizard
                onComplete={() => setTab("history")}
                onCancel={() => setTab("dashboard")}
              />
            </div>
          )}
          {tab === "history" && (
            <div className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-xl font-bold text-slate-900">Generation history</h2>
              <AiStudioHistory />
            </div>
          )}
          {tab === "settings" && (
            <div className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-xl font-bold text-slate-900">Super Admin settings</h2>
              <AiStudioSettingsPanel />
            </div>
          )}
          {tab === "prompts" && (
            <div className="rounded-[24px] border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="mb-4 text-xl font-bold text-slate-900">Prompt management</h2>
              <AiStudioPromptsPanel />
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

export default function AiContentStudio() {
  return (
    <QueryClientProvider client={queryClient}>
      <AiContentStudioInner />
    </QueryClientProvider>
  );
}
