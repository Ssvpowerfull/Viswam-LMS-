import { useCallback, useEffect, useMemo, useRef, useState, Suspense, lazy } from "react";
import { useLocation, useSearch } from "wouter";
import { motion } from "framer-motion";
import {
  BookOpen,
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
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ClassCard } from "@/components/teacher/ClassCard";
import { TeacherLearningPathsPanel } from "@/components/teacher/TeacherLearningPathsPanel";
import { TeacherPeriodsPanel } from "@/components/teacher/TeacherPeriodsPanel";
import { TeacherOttPanel } from "@/components/teacher/TeacherOttPanel";
import { TeacherScopeFilters } from "@/components/teacher/TeacherScopeFilters";
import {
  fetchTeacherDashboard,
  teacherClassOptionsFromScope,
  teacherSubjectOptionsFromScope,
  type TeacherProductScope,
} from "@/lib/teacher-api";
import { classFilterValuesMatch, subjectNameMatchesFilter } from "@/lib/subject-names";
import { ChangePasswordCard } from "@/components/auth/ChangePasswordCard";
import { SwitchProductCard } from "@/components/product/SwitchProductCard";
import { PortalNavButton } from "@/components/portal/PortalNavButton";
import { getUser } from "@/lib/auth-utils";
import { abacusDashboardPath, hasAbacusAccess, switchToAbacusPortal } from "@/lib/product-access";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { AccountScreenMobile } from "@/components/desktop/AccountScreenMobile";

const TeacherHomeMobile = lazy(() => import("@/components/desktop/teacher/TeacherHomeMobile"));
const TeacherLearningPathsStreaming = lazy(
  () => import("@/components/desktop/teacher/TeacherLearningPathsStreaming"),
);
const PeriodsListMobile = lazy(() => import("@/components/desktop/PeriodsListMobile"));

const DESKTOP_APP = isDesktopApp();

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
  const search = useSearch() || "";
  const [tab, setTab] = useState("overview");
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
  const teacherEmail = storedUser?.email || localStorage.getItem("userEmail") || "Teacher";
  const teacherFullName = storedUser?.fullName || undefined;
  const teacherDisplayName = teacherFullName?.trim() || teacherEmail;

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    const data = await fetchTeacherDashboard();
    if (data) {
      setStats((data.stats as DashboardStats) || null);
      setProductScope((data.productScope as TeacherProductScope) || null);
      setAssignedClasses((data.assignedClasses as AssignedClass[]) || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // Keep the active tab in sync with the URL (?tab=) so the desktop bottom bar works.
  useEffect(() => {
    const raw = search || "";
    const q = raw.startsWith("?") ? raw.slice(1) : raw;
    const tabParam = new URLSearchParams(q).get("tab");
    if (
      tabParam === "content" ||
      tabParam === "periods" ||
      tabParam === "classes" ||
      tabParam === "overview" ||
      tabParam === "ott" ||
      tabParam === "account"
    ) {
      setTab(tabParam);
    } else if (!tabParam) {
      setTab("overview");
    }
  }, [search]);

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

  const navigateTab = useCallback(
    (next: string) => {
      if (!DESKTOP_APP) {
        setTab(next);
        return;
      }
      const base = "/teacher/dashboard";
      if (next === "overview") {
        setLocation(base);
      } else {
        setLocation(`${base}?tab=${encodeURIComponent(next)}`);
      }
    },
    [setLocation],
  );

  if (DESKTOP_APP) {
    return (
      <div className="viswam-desktop-frame pb-28">
        {tab === "overview" ? (
          <Suspense fallback={null}>
            <TeacherHomeMobile
              email={teacherEmail}
              fullName={teacherFullName}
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
          />
        ) : tab === "content" ? (
          <Suspense fallback={null}>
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
          {hasAbacusAccess(storedUser) ? (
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
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { label: "Students", value: stats?.totalStudents ?? 0, icon: Users },
            { label: "Classes", value: stats?.totalClasses ?? 0, icon: Layers },
            { label: "Products", value: productScope?.products?.length ?? 0, icon: BookMarked },
            { label: "Avg score", value: `${stats?.averagePerformance ?? 0}%`, icon: Sparkles },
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

        <Tabs value={tab} onValueChange={setTab} className="space-y-4">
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
            <Card className="border-slate-200/80">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-emerald-600" />
                  Your assigned products
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {!productScope?.products?.length ? (
                  <p className="text-sm text-slate-500 py-4 text-center">
                    No products assigned yet. Ask your school admin to assign book products,
                    classes/levels, and subjects in Teacher Management.
                  </p>
                ) : (
                  productScope.products.map((product) => (
                    <motion.div
                      key={product.productCode}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="rounded-xl border border-slate-200 bg-slate-50/50 p-4"
                    >
                      <div className="flex flex-wrap items-center gap-2 mb-3">
                        <p className="font-semibold text-slate-900">{product.productName}</p>
                        <Badge variant="secondary" className="text-[10px]">
                          {product.structureType === "level_based" ? "Level-based" : "Class-based"}
                        </Badge>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {product.slots.map((slot) => (
                          <div
                            key={`${product.productCode}-${slot.classNumber}`}
                            className="rounded-lg bg-white border border-slate-100 px-3 py-2"
                          >
                            <p className="text-sm font-medium text-slate-800">{slot.label}</p>
                            <p className="text-xs text-slate-500 mt-1">
                              {slot.subjects.length
                                ? slot.subjects.join(" · ")
                                : `All ${slot.tag}`}
                            </p>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  ))
                )}
              </CardContent>
            </Card>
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
            <Card className="border-slate-200/80">
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Account</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                <p className="text-sm text-slate-600">{teacherEmail}</p>
              </CardContent>
            </Card>
            <ChangePasswordCard />
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
