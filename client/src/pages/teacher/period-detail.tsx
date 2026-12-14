import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useRoute, useLocation } from "wouter";
import { viswamOttWatchUrl } from "@/lib/learning-path-content";
import type { LearningPathItem } from "@/lib/learning-path-content";
import { ArrowLeft, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PeriodDetailPanel } from "@/components/admin/period-detail-panel";
import { productLabel } from "@/lib/products";
import type { SchoolPeriod } from "@/lib/periods";
import {
  fetchTeacherPeriods,
  fetchTeacherProductNames,
  markTeacherPeriodComplete,
  restudyTeacherPeriod,
  toggleTeacherPeriodContent,
} from "@/lib/teacher-api";
import { useToast } from "@/hooks/use-toast";
import { usePageTitle } from "@/hooks/use-page-title";

export default function TeacherPeriodDetailPage() {
  const [, setLocation] = useLocation();
  const [, params] = useRoute("/teacher/period/:id");
  const periodId = params?.id || "";
  const { toast } = useToast();
  usePageTitle("Period");

  const [loading, setLoading] = useState(true);
  const [periods, setPeriods] = useState<SchoolPeriod[]>([]);
  const [products, setProducts] = useState<{ code: string; name: string }[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [rows, catalog] = await Promise.all([fetchTeacherPeriods(), fetchTeacherProductNames()]);
      setPeriods(rows as SchoolPeriod[]);
      setProducts(catalog);
    } catch (err) {
      setLoadError(loadErrorMessage(err, "this period"));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const period = useMemo(
    () => periods.find((p) => p.id === periodId) || null,
    [periods, periodId],
  );

  const doneSet = useMemo(
    () => new Set((period?.completedContentIds || []).map(String)),
    [period],
  );

  const handleToggleItem = async (p: SchoolPeriod, contentId: string, completed: boolean) => {
    setBusyId(`${p.id}-${contentId}`);
    try {
      const data = await toggleTeacherPeriodContent(p.id, contentId, completed);
      setPeriods(data as SchoolPeriod[]);
    } catch (e: unknown) {
      toast({
        title: "Error",
        description: e instanceof Error ? e.message : "Failed",
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkDone = async (p: SchoolPeriod) => {
    setBusyId(`done-${p.id}`);
    try {
      const data = await markTeacherPeriodComplete(p.id);
      setPeriods(data as SchoolPeriod[]);
      toast({ title: "Period marked complete", description: p.label });
    } catch (e: unknown) {
      toast({
        title: "Not ready yet",
        description: e instanceof Error ? e.message : "Complete every item first",
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRestudy = async (p: SchoolPeriod) => {
    setBusyId(`restudy-${p.id}`);
    try {
      const data = await restudyTeacherPeriod(p.id);
      setPeriods(data as SchoolPeriod[]);
      toast({ title: "Re-study started", description: `${p.label} progress was reset.` });
    } catch (e: unknown) {
      toast({
        title: "Error",
        description: e instanceof Error ? e.message : "Failed",
        variant: "destructive",
      });
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <LoadError className="mx-auto max-w-3xl" message={loadError} onRetry={() => void load()} />
      </div>
    );
  }

  if (!period) {
    return (
      <div className="min-h-screen bg-slate-50 p-6">
        <div className="max-w-3xl mx-auto rounded-xl border bg-white p-8 text-center">
          <p className="text-slate-700 font-medium">Period not found or not in your assignment.</p>
          <Link href="/teacher/dashboard?tab=periods">
            <Button className="mt-4" variant="outline">
              Back to portal
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-emerald-50/30">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center gap-3">
          <Link href="/teacher/dashboard?tab=periods">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="h-4 w-4 mr-1" />
              Portal
            </Button>
          </Link>
          <div>
            <p className="text-xs text-slate-500">
              {period.productCode ? productLabel(period.productCode, products) : "Period"}
            </p>
            <h1 className="font-semibold text-slate-900">{period.label}</h1>
          </div>
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-4 py-6">
        <PeriodDetailPanel
          period={period}
          doneSet={doneSet}
          busyId={busyId}
          onOpenOttVideo={(item: LearningPathItem) => {
            const id = String(item._id || item.id || "");
            if (id) setLocation(viswamOttWatchUrl(id));
          }}
          onToggleItem={handleToggleItem}
          onMarkPeriod={() => void handleMarkDone(period)}
          onRestudy={() => void handleRestudy(period)}
        />
      </main>
    </div>
  );
}
