import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Key, CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { aiStudioApi } from "@/lib/ai-content-studio-api";
import { useToast } from "@/hooks/use-toast";

const PROVIDERS = ["gemini", "openai", "claude", "azure", "groq", "deepseek"];

export function AiStudioSettingsPanel() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [models, setModels] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState<string | null>(null);

  const { data: settings, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["ai-studio-settings"],
    queryFn: () => aiStudioApi.getSettings() as Promise<{ providers?: Array<{
      provider: string;
      hasKey: boolean;
      maskedKey: string;
      model: string;
      lastTestOk?: boolean;
      lastTestMessage?: string;
    }> }>,
  });

  const saveMut = useMutation({
    mutationFn: ({ provider, apiKey, model }: { provider: string; apiKey: string; model?: string }) =>
      aiStudioApi.saveKey({ provider, apiKey, model }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["ai-studio-settings"] });
      toast({ title: "API key saved (encrypted)" });
    },
    onError: (e: Error) => toast({ title: "Save failed", description: e.message, variant: "destructive" }),
  });

  const testConnection = async (provider: string) => {
    setTesting(provider);
    try {
      const result = await aiStudioApi.testKey(provider);
      toast({
        title: result.ok ? "Connection OK" : "Connection failed",
        description: result.message,
        variant: result.ok ? "default" : "destructive",
      });
      qc.invalidateQueries({ queryKey: ["ai-studio-settings"] });
    } finally {
      setTesting(null);
    }
  };

  if (isLoading) return <p className="text-sm text-slate-500">Loading settings…</p>;
  // Never show save controls over settings that failed to load: saving would overwrite real config with blanks.
  if (isError && !settings) return <LoadError message={loadErrorMessage(error, "AI settings")} onRetry={() => void refetch()} />;

  const providers = (settings?.providers || []) as Array<{
    provider: string;
    hasKey: boolean;
    maskedKey: string;
    model: string;
    lastTestOk?: boolean;
    lastTestMessage?: string;
  }>;

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        API keys are encrypted at rest. Only super admins can view or update provider credentials.
      </p>
      {PROVIDERS.map((provider, i) => {
        const row = providers.find((p) => p.provider === provider);
        return (
          <motion.div
            key={provider}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.04 }}
            className="rounded-[24px] border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex items-center gap-2">
              <Key className="h-5 w-5 text-violet-600" />
              <h3 className="font-bold capitalize text-slate-900">{provider}</h3>
              {row?.hasKey && (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                  Configured {row.maskedKey}
                </span>
              )}
              {row?.lastTestOk === true && <CheckCircle2 className="h-4 w-4 text-emerald-600" />}
              {row?.lastTestOk === false && <XCircle className="h-4 w-4 text-red-500" />}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <Label>API key</Label>
                <Input
                  type="password"
                  className="mt-1 rounded-xl"
                  placeholder={row?.hasKey ? "••••••••" : "Paste API key"}
                  value={keys[provider] || ""}
                  onChange={(e) => setKeys((k) => ({ ...k, [provider]: e.target.value }))}
                />
              </div>
              <div>
                <Label>Model</Label>
                <Input
                  className="mt-1 rounded-xl"
                  placeholder={provider === "gemini" ? "gemini-3.1-flash-lite" : "model id"}
                  value={models[provider] ?? row?.model ?? ""}
                  onChange={(e) => setModels((m) => ({ ...m, [provider]: e.target.value }))}
                />
              </div>
            </div>
            <div className="mt-4 flex gap-2">
              <Button
                className="rounded-xl"
                disabled={!keys[provider] || saveMut.isPending}
                onClick={() =>
                  saveMut.mutate({
                    provider,
                    apiKey: keys[provider],
                    model: models[provider] || row?.model,
                  })
                }
              >
                Save
              </Button>
              <Button
                variant="outline"
                className="rounded-xl"
                disabled={!row?.hasKey || testing === provider}
                onClick={() => testConnection(provider)}
              >
                {testing === provider ? <Loader2 className="h-4 w-4 animate-spin" /> : "Test connection"}
              </Button>
            </div>
            {row?.lastTestMessage && (
              <p className="mt-2 text-xs text-slate-500">{row.lastTestMessage}</p>
            )}
          </motion.div>
        );
      })}
    </div>
  );
}
