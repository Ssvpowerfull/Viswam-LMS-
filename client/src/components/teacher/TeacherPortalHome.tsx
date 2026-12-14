import { useCallback, useEffect, useMemo, useRef, useState, Suspense, lazy } from "react";
import { useLocation } from "wouter";
import { LoadError } from "@/components/LoadError";
import {
  GraduationCap,
  Layers,
  Loader2,
  LogOut,
  Sparkles,
  Users,
  Clock,
  BookMarked,
  Tv,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClassCard } from "@/components/teacher/ClassCard";
import { TeacherLearningPathsPanel } from "@/components/teacher/TeacherLearningPathsPanel";
import { TeacherPeriodsPanel } from "@/components/teacher/TeacherPeriodsPanel";
import { TeacherOttPanel } from "@/components/teacher/TeacherOttPanel";
import { TeacherScopeFilters } from "@/components/teacher/TeacherScopeFilters";
import {
  fetchTeacherDashboard,
  prefetchTeacherLearningPathRows,
  teacherClassOptionsFromScope,
  teacherSubjectOptionsFromScope,
  type TeacherProductScope,
} from "@/lib/teacher-api";
import { classFilterValuesMatch, subjectNameMatchesFilter } from "@/lib/subject-names";
import { SwitchProductCard } from "@/components/product/SwitchProductCard";
import { PortalNavButton } from "@/components/portal/PortalNavButton";
import { getUser } from "@/lib/auth-utils";
import { schoolHasOmrAccess, shouldShowAbacusPortalEntry, showTeacherLmsAbacusFeatures, switchToAbacusPortal } from "@/lib/product-access";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { applyDesktopAppShellClass } from "@/lib/desktop-app-shell";
import { useUrlTabParam } from "@/lib/desktop/use-url-tab";
import { writeUiCache } from "@/lib/desktop/ui-cache";
import { AccountScreenMobile } from "@/components/desktop/AccountScreenMobile";
import { LMS_ABACUS_ROUTES } from "@/lib/lms-abacus-routes";
import { ProgramsBrowseLoading } from "@/components/super-admin/StreamingLearningPathsBrowse";

const TeacherHomeMobile = lazy(() => import("@/components/desktop/teacher/TeacherHomeMobile"));
const TeacherLearningPathsStreaming = lazy(
  () => import("@/components/desktop/teacher/TeacherLearningPathsStreaming"),
);
const PeriodsListMobile = lazy(() => import("@/components/desktop/PeriodsListMobile"));

/** Bottom-bar tabs — matches mobile teacher (Home · My Programs · Account). */
const TEACHER_DESKTOP_TABS = new Set(["overview", "content", "account"]);

/** Legacy web-only tabs; still reachable via ?tab= for deep links. */
const TEACHER_DESKTOP_LEGACY_TABS = new Set(["periods", "classes", "ott"]);

const TEACHER_FILTER_STORAGE_KEY = "viswam.teacher.scopeFilters";

function readStoredTeacherFilter(field: "product" | "class" | "subject"): string {
  if (typeof window === "undefined") return "all";
  try {
    const raw = window.localStorage.getItem(TEACHER_FILTER_STORAGE_KEY);
    if (!raw) return "all";
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const value = parsed?.[field];
    return typeof value === "string" && value ? value : "all";
  } catch {
    return "all";
  }
}

type AssignedClass = {
  id: string;
  name: string;
  classNumber?: string;
  section?: string;
  subject?: string;
  schedule?: string;
  room?: string;
  studentCount?: number;
  assignedSubjects?: { name?: string }[];
};

type DashboardStats = {
  totalStudents: number;
  totalClasses: number;
  totalVideos: number;
  averagePerformance: number;
};

export function TeacherPortalHome() {
  const [, setLocation] = useLocation();
  const desktopApp = isDesktopApp();
  const desktopTab = useUrlTabParam(
    new Set([...TEACHER_DESKTOP_TABS, ...TEACHER_DESKTOP_LEGACY_TABS]),
    "overview",
  );
  const [webTab, setWebTab] = useState("overview");
  const tab = desktopApp ? desktopTab : webTab;
  useEffect(() => {
    applyDesktopAppShellClass();
  }, []);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [productScope, setProductScope] = useState<TeacherProductScope | null>(null);
  const [assignedClasses, setAssignedClasses] = useState<AssignedClass[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<string>(() =>
    readStoredTeacherFilter("product"),
  );
  const [selectedClass, setSelectedClass] = useState<string>(() =>
    readStoredTeacherFilter("class"),
  );
  const [selectedSubject, setSelectedSubject] = useState<string>(() =>
    readStoredTeacherFilter("subject"),
  );
  const [expandedClassId, setExpandedClassId] = useState<string | null>(null);
  const productCascadeReady = useRef(false);
  const classCascadeReady = useRef(false);

  const storedUser = getUser();
  const omrEnabled = schoolHasOmrAccess(storedUser);
  const teacherEmail = storedUser?.email || localStorage.getItem("userEmail") || "Teacher";
  const teacherFullName = storedUser?.fullName || undefined;
  const teacherDisplayName = teacherFullName?.trim() || teacherEmail;

  const [dashError, setDashError] = useState("");
  const loadDashboard = useCallback(async () => {
    setLoading(true);
    // fetchTeacherDashboard returns null on a non-OK response and throws on a network failure
    let reached = true;
    const data = await fetchTeacherDashboard().catch(() => {
      reached = false;
      return null;
    });
    setDashError(data ? "" : `Could not load your dashboard.${reached ? "" : " Check your connection and try again."}`);
    if (data) {
      setStats((data.stats as DashboardStats) || null);
      setProductScope((data.productScope as TeacherProductScope) || null);
      setAssignedClasses((data.assignedClasses as AssignedClass[]) || []);
      writeUiCache("teacher-home", {
        stats: (data.stats as Record<string, number>) || {},
        scope: (data.productScope as TeacherProductScope) || null,
      });
    }
    setLoading(false);
    prefetchTeacherLearningPathRows();
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const navigateTab = useCallback(
    (next: string) => {
      if (desktopApp) {
        const base = "/teacher/dashboard";
        setLocation(next === "overview" ? base : `${base}?tab=${encodeURIComponent(next)}`);
        return;
      }
      setWebTab(next);
    },
    [desktopApp, setLocation],
  );

  // Changing product clears the downstream class + subject (skip on first mount so
  // restored filters survive a page refresh).
  useEffect(() => {
    if (!productCascadeReady.current) {
      productCascadeReady.current = true;
      return;
    }
    setSelectedClass("all");
    setSelectedSubject("all");
  }, [selectedProduct]);

  // Changing class clears the downstream subject (skip first mount).
  useEffect(() => {
    if (!classCascadeReady.current) {
      classCascadeReady.current = true;
      return;
    }
    setSelectedSubject("all");
  }, [selectedClass]);

  // Persist filters so they survive navigation + refresh.
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        TEACHER_FILTER_STORAGE_KEY,
        JSON.stringify({
          product: selectedProduct,
          class: selectedClass,
          subject: selectedSubject,
        }),
      );
    } catch {
      /* ignore storage errors */
    }
  }, [selectedProduct, selectedClass, selectedSubject]);

  const classOptions = useMemo(
    () => teacherClassOptionsFromScope(productScope, selectedProduct),
    [productScope, selectedProduct],
  );

  const subjectOptions = useMemo(
    () => teacherSubjectOptionsFromScope(productScope, selectedProduct, selectedClass),
    [productScope, selectedProduct, selectedClass],
  );

  // Drop a restored/stale class or subject that no longer exists in the loaded scope
  // so the chips never end up pointing at something invisible.
  useEffect(() => {
    if (!productScope) return;
    if (
      selectedClass !== "all" &&
      !classOptions.some((c) => classFilterValuesMatch(c, selectedClass))
    ) {
      setSelectedClass("all");
    }
  }, [productScope, classOptions, selectedClass]);

  useEffect(() => {
    if (!productScope) return;
    if (
      selectedSubject !== "all" &&
      !subjectOptions.some((s) => subjectNameMatchesFilter(s, selectedSubject))
    ) {
      setSelectedSubject("all");
    }
  }, [productScope, subjectOptions, selectedSubject]);

  const scopeFilters = (
    <TeacherScopeFilters
      productScope={productScope}
      selectedProduct={selectedProduct}
      selectedClass={selectedClass}
      selectedSubject={selectedSubject}
      classOptions={classOptions}
      subjectOptions={subjectOptions}
      onProductChange={setSelectedProduct}
      onClassChange={setSelectedClass}
      onSubjectChange={setSelectedSubject}
    />
  );

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("userRole");
    localStorage.removeItem("userEmail");
    setLocation("/auth/login");
  };

  if (desktopApp) {
    return (
      <div key={tab}>
        {tab === "overview" && dashError ? (
          <LoadError className="m-4" message={dashError} onRetry={() => void loadDashboard()} />
        ) : null}
        {tab === "overview" ? (
          <Suspense
            fallback={
              <div className="vd-content flex min-h-[50vh] flex-col items-center justify-center gap-3 px-4 py-24">
                <ProgramsBrowseLoading label="Loading…" />
              </div>
            }
          >
            <TeacherHomeMobile
              email={teacherEmail}
              fullName={teacherFullName}
              productScope={loading ? undefined : productScope}
              stats={loading ? undefined : stats ?? undefined}
              onNavigate={navigateTab}
              onLogout={handleLogout}
            />
          </Suspense>
        ) : tab === "account" ? (
          <AccountScreenMobile
            email={teacherEmail}
            name={teacherDisplayName}
            roleLabel="Teacher"
            onLogout={handleLogout}
            showUsage
            ottAudience="teacher"
            studentReportsHref={
              showTeacherLmsAbacusFeatures(storedUser)
                ? LMS_ABACUS_ROUTES.teacher.reports
                : undefined
            }
            myReportsHref={
              showTeacherLmsAbacusFeatures(storedUser)
                ? LMS_ABACUS_ROUTES.teacher.practiceResults
                : undefined
            }
            omrScannerHref={omrEnabled ? "/teacher/omr" : undefined}
            omrResultsHref={omrEnabled ? "/teacher/omr-results" : undefined}
            omrLeaderboardHref={omrEnabled ? "/teacher/omr-leaderboard" : undefined}
          />
        ) : tab === "content" ? (
          <Suspense fallback={
            <div className="vd-content flex min-h-[calc(100dvh-5rem)] flex-col px-4 pb-28 pt-3 sm:px-6">
              <ProgramsBrowseLoading label="Loading My Programs…" />
            </div>
          }>
            <TeacherLearningPathsStreaming productScope={productScope} />
          </Suspense>
        ) : tab === "periods" ? (
          <Suspense fallback={null}>
            <PeriodsListMobile
              role="teacher"
              products={(productScope?.products || []).map((p) => ({
                code: p.productCode,
                name: p.productName,
              }))}
            />
          </Suspense>
        ) : (
          <div className="vd-content px-4 pb-8 pt-4 sm:px-6">
            {loading ? (
              <div className="flex justify-center py-24">
                <Loader2 className="h-8 w-8 animate-spin" style={{ color: "var(--m-accent)" }} />
              </div>
            ) : tab === "ott" ? (
              <div className="space-y-4">
                {scopeFilters}
                <TeacherOttPanel
                  selectedProduct={selectedProduct}
                  classFilter={selectedClass}
                  subjectFilter={selectedSubject}
                />
              </div>
            ) : tab === "classes" ? (
              assignedClasses.length === 0 ? (
                <p className="py-12 text-center text-sm" style={{ color: "var(--m-text-muted)" }}>
                  No classes assigned yet.
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {assignedClasses.map((cls) => (
                    <ClassCard
                      key={cls.id}
                      name={cls.name}
                      subject={cls.subject || "General"}
                      studentCount={cls.studentCount ?? 0}
                      schedule={cls.schedule || "Not scheduled"}
                      room={cls.room || "—"}
                      expanded={expandedClassId === cls.id}
                      onToggleStudents={() =>
                        setExpandedClassId((prev) => (prev === cls.id ? null : cls.id))
                      }
                      students={[]}
                    />
                  ))}
                </div>
              )
            ) : null}
          </div>
        )}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 via-white to-emerald-50/40">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-emerald-50/30">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md sticky top-0 z-30">
        <div className="relative max-w-6xl mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0 z-[2]">
            <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-md shrink-0">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-xs text-slate-500 uppercase tracking-wide">Teacher Portal</p>
              <h1 className="font-semibold text-slate-900 truncate">{teacherEmail}</h1>
            </div>
          </div>
          {shouldShowAbacusPortalEntry(storedUser) ? (
            <div className="pointer-events-none absolute inset-x-0 top-1/2 z-[1] flex -translate-y-1/2 justify-center px-28">
              <div className="pointer-events-auto">
                <PortalNavButton
                  portal="abacus"
                  onClick={() => setLocation(switchToAbacusPortal(storedUser?.role))}
                />
              </div>
            </div>
          ) : null}
          <div className="flex shrink-0 items-center gap-2 z-[2]">
            <Button variant="outline" size="sm" onClick={handleLogout} className="shrink-0">
            <LogOut className="h-4 w-4 mr-1.5" />
            Sign out
          </Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        {dashError ? <LoadError message={dashError} onRetry={() => void loadDashboard()} /> : null}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Students", value: dashError ? "—" : stats?.totalStudents ?? 0, icon: Users },
            { label: "Classes", value: dashError ? "—" : stats?.totalClasses ?? 0, icon: Layers },
            { label: "Products", value: dashError ? "—" : productScope?.products?.length ?? 0, icon: BookMarked },
            { label: "Avg score", value: dashError ? "—" : `${stats?.averagePerformance ?? 0}%`, icon: Sparkles },
          ].map((item) => (
            <Card key={item.label} className="border-slate-200/80 shadow-sm">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-9 w-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <item.icon className="h-4 w-4" />
                </div>
                <div>
                  <p className="text-xs text-slate-500">{item.label}</p>
                  <p className="text-lg font-bold text-slate-900">{item.value}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <Tabs value={tab} onValueChange={setWebTab} className="space-y-4">
          <TabsList className="bg-white border border-slate-200 p-1 h-auto flex-wrap justify-start">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="content">My Content</TabsTrigger>
            <TabsTrigger
              value="ott"
              className="gap-1.5 text-slate-600 data-[state=active]:bg-[#1A3557] data-[state=active]:text-white data-[state=active]:shadow-sm"
            >
              <Tv className="h-3.5 w-3.5" />
              Viswam OTT
            </TabsTrigger>
            <TabsTrigger value="periods">Periods</TabsTrigger>
            <TabsTrigger value="classes">Classes</TabsTrigger>
            <TabsTrigger value="account">Account</TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-4 mt-0">
            <Suspense fallback={null}>
              <TeacherHomeMobile
                email={teacherEmail}
                fullName={teacherFullName}
                onNavigate={setWebTab}
                onLogout={handleLogout}
                embedded
              />
            </Suspense>
          </TabsContent>

          <TabsContent value="content" className="space-y-4 mt-0">
            {scopeFilters}
            <TeacherLearningPathsPanel
              productScope={productScope}
              selectedProduct={selectedProduct}
              classFilter={selectedClass}
              subjectFilter={selectedSubject}
            />
          </TabsContent>

          <TabsContent value="ott" className="space-y-4 mt-0">
            {scopeFilters}
            <TeacherOttPanel
              selectedProduct={selectedProduct}
              classFilter={selectedClass}
              subjectFilter={selectedSubject}
            />
          </TabsContent>

          <TabsContent value="periods" className="space-y-4 mt-0">
            <Card className="border-slate-200/80">
              <CardHeader className="pb-2 border-b bg-slate-50/50">
                <CardTitle className="text-base flex items-center gap-2">
                  <Clock className="h-4 w-4 text-emerald-600" />
                  Assigned product periods
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-4 space-y-4">
                {scopeFilters}
                <TeacherPeriodsPanel
                  productScope={productScope}
                  selectedProduct={selectedProduct}
                  classFilter={selectedClass}
                  subjectFilter={selectedSubject}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="classes" className="mt-0">
            {assignedClasses.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="py-12 text-center text-slate-500 text-sm">
                  No classes assigned yet.
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {assignedClasses.map((cls) => (
                  <ClassCard
                    key={cls.id}
                    name={cls.name}
                    subject={cls.subject || "General"}
                    studentCount={cls.studentCount ?? 0}
                    schedule={cls.schedule || "Not scheduled"}
                    room={cls.room || "—"}
                    expanded={expandedClassId === cls.id}
                    onToggleStudents={() =>
                      setExpandedClassId((prev) => (prev === cls.id ? null : cls.id))
                    }
                    students={[]}
                  />
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="account" className="space-y-4 mt-0">
            <SwitchProductCard className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-emerald-400 hover:bg-emerald-50/40" />
            <AccountScreenMobile
              email={teacherEmail}
              name={teacherDisplayName}
              roleLabel="Teacher"
              onLogout={handleLogout}
              showUsage
              ottAudience="teacher"
              studentReportsHref={
                showTeacherLmsAbacusFeatures(storedUser)
                  ? LMS_ABACUS_ROUTES.teacher.reports
                  : undefined
              }
              myReportsHref={
                showTeacherLmsAbacusFeatures(storedUser)
                  ? LMS_ABACUS_ROUTES.teacher.practiceResults
                  : undefined
              }
              omrScannerHref={omrEnabled ? "/teacher/omr" : undefined}
              omrResultsHref={omrEnabled ? "/teacher/omr-results" : undefined}
              omrLeaderboardHref={omrEnabled ? "/teacher/omr-leaderboard" : undefined}
            />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
