import { useEffect, useState, useMemo } from "react";
import { LoadError } from "@/components/LoadError";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  Package,
  Users,
  GraduationCap,
  UserPlus,
  BookOpen,
  Loader2,
  Lock,
  Clock,
  Tv,
  Layers,
  School,
} from "lucide-react";
import { API_BASE_URL } from "@/lib/api-config";
import {
  fetchAdminProductWorkspace,
  productLabel,
  classLicensedInAssignment,
  type ProductWorkspace,
} from "@/lib/products";
import { teacherProductsLabel } from "@/lib/teacher-product-labels";
import { cn } from "@/lib/utils";
import { formatClassLabel } from "@/lib/class-display";

type Props = {
  schoolName?: string;
  onNavigate: (tab: string) => void;
};

type StudentRow = { assignedClass?: string; id?: string; _id?: string };

type TeacherRow = {
  id?: string;
  _id?: string;
  fullName?: string;
  email?: string;
  department?: string;
  productsLabel?: string;
  productNames?: string[];
  productAssignments?: { productCode: string }[];
};

export default function AdminHome({ schoolName, onNavigate }: Props) {
  const [workspace, setWorkspace] = useState<ProductWorkspace | null>(null);
  // null = not loaded (failed), so the hero never shows a fake 0
  const [stats, setStats] = useState<{ students: number; teachers: number; classes: number } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [classCounts, setClassCounts] = useState<Record<string, number>>({});
  const [teachers, setTeachers] = useState<TeacherRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      const token = localStorage.getItem("authToken");
      const headers = {
        Authorization: `Bearer ${token || ""}`,
        "Content-Type": "application/json",
      };

      const [w, statsRes, studentsRes, teachersRes] = await Promise.all([
        fetchAdminProductWorkspace(),
        fetch(`${API_BASE_URL}/api/admin/dashboard/stats`, { headers }).catch(() => null),
        fetch(`${API_BASE_URL}/api/admin/students`, { headers }).catch(() => null),
        fetch(`${API_BASE_URL}/api/admin/teachers`, { headers }).catch(() => null),
      ]);

      setWorkspace(w);
      const failed: string[] = [];
      if (!w) failed.push("licensed programs");

      if (statsRes?.ok) {
        const j = await statsRes.json();
        const d = j.data || j;
        setStats({
          students: d.totalStudents ?? d.students ?? 0,
          teachers: d.totalTeachers ?? d.teachers ?? 0,
          classes: d.totalClasses ?? d.classes ?? 0,
        });
      } else {
        setStats(null);
        failed.push("school totals");
      }

      if (studentsRes?.ok) {
        const j = await studentsRes.json();
        const list: StudentRow[] = j.data || j || [];
        const counts: Record<string, number> = {};
        for (const s of list) {
          const cid = String(s.assignedClass || "");
          if (!cid) continue;
          counts[cid] = (counts[cid] || 0) + 1;
        }
        setClassCounts(counts);
      } else {
        failed.push("class sizes");
      }

      if (teachersRes?.ok) {
        const j = await teachersRes.json();
        const raw = Array.isArray(j) ? j : j.data || j.teachers || [];
        const rows = Array.isArray(raw) ? raw : [];
        setTeachers(
          rows.map((t: TeacherRow) => ({
            ...t,
            id: String(t.id || t._id || ""),
          })),
        );
      } else {
        setTeachers([]);
        failed.push("teachers");
      }

      setLoadError(failed.length ? `Could not load ${failed.join(", ")}.` : "");
      setLoading(false);
    };
    load();
  }, [reloadKey]);

  const assignments = workspace?.admin.productAssignments || [];
  const products = workspace?.products || [];
  const classes = workspace?.classes || [];

  const classesByProduct = useMemo(() => {
    const map = new Map<string, typeof classes>();
    for (const a of assignments) {
      const code = a.productCode;
      const linked = classes.filter((c) => classLicensedInAssignment(a, c.classNumber));
      map.set(`${code}-${a.classesFrom}-${a.classesTo}`, linked);
    }
    return map;
  }, [assignments, classes]);

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
      </div>
    );
  }

  if (!assignments.length) {
    return (
      <Card className="border-slate-200">
        <CardContent className="py-12 text-center text-sm text-slate-600">
          No book products assigned yet. Contact your platform administrator to configure your
          school license.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 max-w-6xl">
      {loadError ? <LoadError message={loadError} onRetry={() => setReloadKey((k) => k + 1)} /> : null}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0B1F3A] via-[#153456] to-[#1e4a7a] p-6 sm:p-8 text-white shadow-lg">
        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-300/90">
              School admin
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              Welcome back, {schoolName || "your school"}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-white/80 sm:text-base">
              Manage students, teachers, licensed products, periods, and Viswam OTT for your school.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button
                className="rounded-xl bg-white font-semibold text-[#0B1F3A] hover:bg-white/90"
                size="sm"
                onClick={() => onNavigate("classes")}
              >
                <Layers className="mr-2 h-4 w-4" />
                Classes
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl border-white/30 bg-white/10 text-white hover:bg-white/20"
                onClick={() => onNavigate("eduott")}
              >
                <Tv className="mr-2 h-4 w-4" />
                Viswam OTT
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="rounded-xl border-white/30 bg-white/10 text-white hover:bg-white/20"
                onClick={() => onNavigate("periods")}
              >
                <Clock className="mr-2 h-4 w-4" />
                Periods
              </Button>
            </div>
          </div>
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md">
            <div className="flex items-center gap-2 text-white/90">
              <School className="h-4 w-4 text-amber-300" />
              <span className="text-sm font-semibold">Your school</span>
            </div>
            <p className="mt-2 text-3xl font-bold text-white">{assignments.length}</p>
            <p className="text-xs text-white/70">
              licensed product{assignments.length !== 1 ? "s" : ""} · {stats?.students ?? "—"} students ·{" "}
              {stats?.teachers ?? "—"} teachers · {classes.length} classes
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-emerald-50 flex items-center justify-center">
              <Package className="h-5 w-5 text-emerald-700" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Products</p>
              <p className="text-xl font-semibold text-slate-900">{assignments.length}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-slate-100 flex items-center justify-center">
              <Users className="h-5 w-5 text-slate-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Students</p>
              <p className="text-xl font-semibold text-slate-900">{stats?.students ?? "—"}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-slate-100 flex items-center justify-center">
              <GraduationCap className="h-5 w-5 text-slate-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Teachers</p>
              <p className="text-xl font-semibold text-slate-900">{stats?.teachers ?? "—"}</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-slate-200 shadow-sm">
          <CardContent className="pt-5 pb-5 flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-slate-100 flex items-center justify-center">
              <BookOpen className="h-5 w-5 text-slate-600" />
            </div>
            <div>
              <p className="text-xs text-slate-500">Classes</p>
              <p className="text-xl font-semibold text-slate-900">{classes.length}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-slate-500 uppercase tracking-wide flex items-center gap-2">
            <Package className="h-4 w-4" />
            Assigned products
            <span className="normal-case text-slate-400 font-normal">
              ({assignments.length})
            </span>
          </h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {assignments.map((a) => {
            const key = `chip-${a.productCode}-${a.classesFrom}-${a.classesTo}`;
            return (
              <div
                key={key}
                className="rounded-xl border border-slate-200 bg-gradient-to-br from-white to-emerald-50/40 p-4 shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <div className="h-9 w-9 shrink-0 rounded-lg bg-emerald-100 flex items-center justify-center">
                    <Package className="h-4 w-4 text-emerald-700" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">
                      {productLabel(a.productCode, products)}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Classes {a.classesFrom}–{a.classesTo}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-medium text-slate-500 uppercase tracking-wide flex items-center gap-2">
            <UserPlus className="h-4 w-4" />
            Teachers
            <span className="normal-case text-slate-400 font-normal">
              ({teachers.length || (stats?.teachers ?? "—")} assigned)
            </span>
          </h2>
          {teachers.length > 0 ? (
            <Button variant="outline" size="sm" onClick={() => onNavigate("teachers")}>
              Manage teachers
            </Button>
          ) : null}
        </div>

        {teachers.length === 0 ? (
          <Card className="border-slate-200 shadow-sm">
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No teachers yet. Open <strong>Teachers</strong> in the sidebar to add staff, or ask
              your platform administrator.
            </CardContent>
          </Card>
        ) : (
          <div className="grid gap-2 sm:grid-cols-2">
            {teachers.slice(0, 8).map((t) => {
              const productsLine = teacherProductsLabel(t, workspace?.products);
              return (
              <Card key={t.id} className="border-slate-200 shadow-sm">
                <CardContent className="py-3 px-4 flex items-start gap-3">
                  <div className="h-9 w-9 shrink-0 rounded-lg bg-emerald-50 flex items-center justify-center">
                    <GraduationCap className="h-4 w-4 text-emerald-700" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 truncate">
                      {t.fullName || "Teacher"}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{t.email || "—"}</p>
                    {productsLine ? (
                      <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{productsLine}</p>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            );
            })}
          </div>
        )}

        {teachers.length > 8 ? (
          <p className="text-xs text-slate-500">
            Showing 8 of {teachers.length}. Use <strong>Teachers</strong> in the sidebar for the full
            list.
          </p>
        ) : null}
      </div>

      <div className="space-y-4">
        <h2 className="text-sm font-medium text-slate-500 uppercase tracking-wide flex items-center gap-2">
          <Package className="h-4 w-4" />
          Your book products
        </h2>
        {assignments.map((a, i) => {
          const perClass = a.maxStrengthPerClass ?? a.maxStrength ?? 0;
          const slots =
            a.classSlotsInRange ??
            (() => {
              const from = parseInt(a.classesFrom, 10);
              const to = parseInt(a.classesTo, 10);
              if (!Number.isFinite(from) || !Number.isFinite(to)) return 0;
              return Math.max(0, Math.max(from, to) - Math.min(from, to) + 1);
            })();
          const totalMax = a.totalMaxStrength ?? perClass * slots;
          const used = a.currentCount ?? 0;
          const pct = totalMax > 0 ? Math.min(100, (used / totalMax) * 100) : 0;
          const key = `${a.productCode}-${a.classesFrom}-${a.classesTo}`;
          const linkedClasses =
            classesByProduct.get(key) ||
            classes.filter((c) => classLicensedInAssignment(a, c.classNumber));
          const licensedClassLabels =
            a.classLicenses?.length
              ? [...new Set(a.classLicenses.map((l) => String(l.classNumber).trim()).filter(Boolean))].join(", ")
              : `${a.classesFrom}–${a.classesTo}`;

          return (
            <Card key={key} className="border-slate-200 shadow-sm overflow-hidden">
              <CardHeader className="pb-2 bg-slate-50/80 border-b border-slate-100">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base font-semibold text-slate-900">
                      {productLabel(a.productCode, products)}
                    </CardTitle>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Classes {licensedClassLabels}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "gap-1",
                      a.isFull ? "border-red-200 bg-red-50 text-red-800" : "border-slate-200",
                    )}
                  >
                    <Lock className="h-3 w-3" />
                    {perClass} per class
                    {slots > 0 ? ` · ${used} / ${totalMax} total` : ""}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                <div>
                  <div className="flex justify-between text-xs text-slate-500 mb-1">
                    <span>Total capacity ({perClass} × {slots} classes)</span>
                    <span>{a.remaining ?? Math.max(0, totalMax - used)} seats left</span>
                  </div>
                  <Progress value={pct} className="h-2" />
                </div>

                {linkedClasses.length > 0 ? (
                  <div>
                    <p className="text-xs font-medium text-slate-500 mb-2">Assigned classes</p>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {linkedClasses.map((c) => {
                        const enrolled = classCounts[c._id] || 0;
                        const classFull = perClass > 0 && enrolled >= perClass;
                        const classPct =
                          perClass > 0 ? Math.min(100, (enrolled / perClass) * 100) : 0;
                        return (
                          <div
                            key={c._id}
                            className={cn(
                              "rounded-lg border bg-white px-3 py-2.5 text-sm",
                              classFull ? "border-red-100" : "border-slate-100",
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-slate-800">
                                {formatClassLabel(c.classNumber)}
                              </span>
                              <span
                                className={cn(
                                  "text-xs font-medium tabular-nums",
                                  classFull ? "text-red-700" : "text-slate-600",
                                )}
                              >
                                {enrolled} / {perClass}
                              </span>
                            </div>
                            <Progress value={classPct} className="h-1.5 mt-2" />
                            <span className="text-slate-500 text-xs block mt-1">
                              {classFull
                                ? "Full"
                                : `${Math.max(0, perClass - enrolled)} seat${perClass - enrolled !== 1 ? "s" : ""} left`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-md px-3 py-2">
                    Classes for this range are being set up. Refresh shortly or contact support if
                    this persists.
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <p className="text-xs text-slate-400">
        Learning Paths and Viswam OTT are available from the sidebar. Timetable and Calendar are under
        their menu items.
      </p>
    </div>
  );
}
