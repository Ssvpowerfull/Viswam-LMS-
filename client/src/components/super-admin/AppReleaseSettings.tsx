import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  fetchAppReleaseConfig,
  saveAppReleaseConfig,
  type AppReleaseConfig,
  type PlatformReleaseConfig,
} from "@/lib/app-release";
import { Loader2 } from "lucide-react";

type PlatformKey = keyof Pick<AppReleaseConfig, "android" | "ios" | "desktop">;

const PLATFORM_LABELS: Record<PlatformKey, string> = {
  android: "Android (Play Store)",
  ios: "iOS",
  desktop: "Windows desktop",
};

function PlatformCard({
  label,
  value,
  onChange,
}: {
  label: string;
  value: PlatformReleaseConfig;
  onChange: (next: PlatformReleaseConfig) => void;
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <h3 className="text-base font-bold text-slate-900">{label}</h3>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label>Latest version</Label>
          <Input
            value={value.latestVersion}
            onChange={(e) => onChange({ ...value, latestVersion: e.target.value })}
            placeholder="1.1.2"
          />
        </div>
        <div className="space-y-2">
          <Label>Minimum version</Label>
          <Input
            value={value.minimumVersion}
            onChange={(e) => onChange({ ...value, minimumVersion: e.target.value })}
            placeholder="1.1.0"
          />
          <p className="text-xs text-muted-foreground">
            Users below this version are always blocked, even if force update is off.
          </p>
        </div>
      </div>
      <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">Force update</p>
          <p className="text-xs text-muted-foreground mt-1">
            When enabled, anyone below latest version must update before using the app.
          </p>
        </div>
        <Switch
          checked={value.forceUpdate}
          onCheckedChange={(forceUpdate) => onChange({ ...value, forceUpdate })}
        />
      </div>
      <div className="space-y-2">
        <Label>Download / store URL</Label>
        <Input
          value={value.updateUrl}
          onChange={(e) => onChange({ ...value, updateUrl: e.target.value })}
          placeholder="APK link, Play Store, or installer URL"
        />
      </div>
      <div className="space-y-2">
        <Label>Message for users</Label>
        <Textarea
          value={value.message}
          onChange={(e) => onChange({ ...value, message: e.target.value })}
          rows={3}
        />
      </div>
    </div>
  );
}

export default function AppReleaseSettings() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<AppReleaseConfig | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const token = localStorage.getItem("authToken") || "";
    const res = await fetchAppReleaseConfig(token);
    if (!res.ok || !res.data) {
      toast({ title: "Error", description: res.message, variant: "destructive" });
      setLoading(false);
      return;
    }
    setConfig(res.data);
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!config) return;
    setSaving(true);
    const token = localStorage.getItem("authToken") || "";
    const res = await saveAppReleaseConfig(token, config);
    setSaving(false);
    if (!res.ok) {
      toast({ title: "Save failed", description: res.message, variant: "destructive" });
      return;
    }
    if (res.data) setConfig(res.data);
    toast({
      title: "Saved",
      description: "Users on older builds will be prompted on next app open.",
    });
  };

  if (loading || !config) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        Loading app update policy…
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <p className="text-sm text-slate-600">
        After you publish a new APK or desktop installer, set the version numbers here. Turn on{" "}
        <strong>Force update</strong> for critical bug fixes so users cannot skip the update.
      </p>
      {(Object.keys(PLATFORM_LABELS) as PlatformKey[]).map((key) => (
        <PlatformCard
          key={key}
          label={PLATFORM_LABELS[key]}
          value={config[key]}
          onChange={(next) => setConfig({ ...config, [key]: next })}
        />
      ))}
      <Button onClick={() => void save()} disabled={saving} className="rounded-xl">
        {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
        Save update policy
      </Button>
    </div>
  );
}
