import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { FileText, History, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { aiStudioApi } from "@/lib/ai-content-studio-api";
import { useToast } from "@/hooks/use-toast";

type PromptDoc = {
  tool: string;
  toolName: string;
  systemPrompt: string;
  templatePrompt: string;
  validationPrompt: string;
  activeVersion: string;
  history: Array<{ _id: string; version: string; note?: string; createdAt: string }>;
};

export function AiStudioPromptsPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [selected, setSelected] = useState("");
  const [systemPrompt, setSystemPrompt] = useState("");
  const [templatePrompt, setTemplatePrompt] = useState("");
  const [validationPrompt, setValidationPrompt] = useState("");

  const { data: prompts = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["ai-prompts"],
    queryFn: () => aiStudioApi.listPrompts() as Promise<PromptDoc[]>,
  });

  const active = prompts.find((p) => p.tool === selected) || prompts[0];

  useEffect(() => {
    if (prompts.length && !selected) {
      const first = prompts[0];
      setSelected(first.tool);
      setSystemPrompt(first.systemPrompt);
      setTemplatePrompt(first.templatePrompt);
      setValidationPrompt(first.validationPrompt);
    }
  }, [prompts, selected]);

  const loadPrompt = (tool: string) => {
    setSelected(tool);
    const p = prompts.find((x) => x.tool === tool);
    if (p) {
      setSystemPrompt(p.systemPrompt);
      setTemplatePrompt(p.templatePrompt);
      setValidationPrompt(p.validationPrompt);
    }
  };

  const saveMut = useMutation({
    mutationFn: () =>
      aiStudioApi.updatePrompt(selected || active?.tool, {
        systemPrompt,
        templatePrompt,
        validationPrompt,
        note: "Manual edit",
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-prompts"] });
      toast({ title: "Prompt updated", description: "New version saved to history." });
    },
  });

  const rollbackMut = useMutation({
    mutationFn: (historyId: string) =>
      aiStudioApi.rollbackPrompt(selected || active?.tool, historyId) as Promise<PromptDoc>,
    onSuccess: (doc: PromptDoc) => {
      setSystemPrompt(doc.systemPrompt);
      setTemplatePrompt(doc.templatePrompt);
      setValidationPrompt(doc.validationPrompt);
      qc.invalidateQueries({ queryKey: ["ai-prompts"] });
      toast({ title: "Rolled back" });
    },
  });

  if (isLoading) {
    return <p className="text-sm text-slate-500">Loading prompts…</p>;
  }
  if (isError && !prompts.length) {
    return <LoadError message={loadErrorMessage(error, "prompts")} onRetry={() => void refetch()} />;
  }
  if (!prompts.length) {
    return <p className="text-sm text-slate-500">No prompts configured yet.</p>;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <div className="space-y-2">
        <Label>Tool</Label>
        <Select value={selected || active?.tool} onValueChange={loadPrompt}>
          <SelectTrigger className="rounded-2xl"><SelectValue /></SelectTrigger>
          <SelectContent>
            {prompts.map((p) => (
              <SelectItem key={p.tool} value={p.tool}>{p.toolName || p.tool}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
          <p className="font-semibold">Version {active?.activeVersion}</p>
          <p className="mt-1">Use {"{{topic}}"}, {"{{context}}"}, {"{{board}}"} in templates.</p>
        </div>
      </div>

      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
        <div>
          <Label className="flex items-center gap-2"><FileText className="h-4 w-4" /> System prompt</Label>
          <Textarea className="mt-1 min-h-[100px] rounded-2xl font-mono text-sm" value={systemPrompt} onChange={(e) => setSystemPrompt(e.target.value)} />
        </div>
        <div>
          <Label>Template prompt</Label>
          <Textarea className="mt-1 min-h-[140px] rounded-2xl font-mono text-sm" value={templatePrompt} onChange={(e) => setTemplatePrompt(e.target.value)} />
        </div>
        <div>
          <Label>Validation prompt</Label>
          <Textarea className="mt-1 min-h-[80px] rounded-2xl font-mono text-sm" value={validationPrompt} onChange={(e) => setValidationPrompt(e.target.value)} />
        </div>
        <Button className="rounded-2xl" onClick={() => saveMut.mutate()} disabled={saveMut.isPending}>
          Save prompt version
        </Button>

        {(active?.history?.length ?? 0) > 0 && (
          <div className="rounded-[24px] border border-slate-200 p-4">
            <h4 className="flex items-center gap-2 font-bold text-slate-900">
              <History className="h-4 w-4" /> Version history
            </h4>
            <ul className="mt-3 space-y-2">
              {[...(active?.history || [])].reverse().slice(0, 8).map((h) => (
                <li key={h._id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span>{h.version} — {h.note || "snapshot"}</span>
                  <Button size="sm" variant="ghost" onClick={() => rollbackMut.mutate(h._id)}>
                    <RotateCcw className="h-4 w-4" />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </motion.div>
    </div>
  );
}
