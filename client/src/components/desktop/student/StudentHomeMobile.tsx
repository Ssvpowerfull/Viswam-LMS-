import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Flag,
  LogOut,
  Play,
  Trophy,
  RefreshCw,
  CloudOff,
  Lock,
} from "lucide-react";
import { Link, useLocation } from "wouter";
import { ViswamLogo } from "@/components/brand/ViswamLogo";
import { GamificationStrip } from "@/components/learning-ecosystem/GamificationStrip";
import { StudentDashboardOttSection } from "@/components/desktop/student/StudentDashboardOttSection";
import {
  assignedProductsFromScope,
  buildStudentProductScope,
} from "@/lib/paths-browse-scope";
import { fetchDashboardBootstrap } from "@/lib/dashboard-bootstrap";
import {
  computeGamificationProfile,
  mergeGamificationProfile,
  type StudentGamificationProfile,
} from "@/lib/gamification/compute-profile";
import { fetchGamificationProfile, pingStudyStreak } from "@/lib/gamification/api";
import { fetchStudentOttCatalog } from "@/lib/ott/quota-api";
import type { TeacherOttVideo } from "@/lib/ott/quota-api";
import { getUser } from "@/lib/auth-utils";
import { formatWelcomeGreeting } from "@/lib/time-greeting";
import { fetchAuthUser } from "@/lib/auth-session";
import { hasAbacusAccess } from "@/lib/product-access";
import { MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";
import { openLicensedProgram } from "@/lib/lms-abacus-navigation";
import { withLmsAbacusAssignedProducts } from "@/lib/abacus-product";
import {
  buildDashboardProgramTiles,
  CENTURY_SKILLS_LABEL,
  CENTURY_SKILLS_SUBTITLE,
} from "@/lib/desktop/dashboard-tiles";
import { sortLicensedProductsByCatalogOrder, type AssignedProduct } from "@/lib/products";
import { subjectTheme } from "@/lib/gamification/constants";
import { cn } from "@/lib/utils";
import { usePageTitle } from "@/hooks/use-page-title";

type DashboardSubject = {
  id?: string;
  _id?: string;
  name: string;
  contentCount?: number;
};

function studentFirstName(fullName?: string): string {
  const name = String(fullName || "").trim();
  if (!name) return "Student";
  return name.split(/\s+/)[0] || "Student";
}

function SubjectCard({
  subject,
  progress,
  onPress,
}: {
  subject: DashboardSubject;
  progress: number;
  onPress: () => void;
}) {
  const theme = subjectTheme(subject.name);
  const contentCount = subject.contentCount ?? 0;

  return (
    <button type="button" onClick={onPress} className="w-full overflow-hidden rounded-xl text-left">
      <div className={cn("relative min-h-[140px] bg-gradient-to-br p-4", theme.gradientClass)}>
        <div className="flex items-start justify-between">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/15">
            <BookOpen className="h-5 w-5 text-white" />
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-white/50 bg-white/10">
            <span className="text-[11px] font-bold text-white">{progress}%</span>
          </div>
        </div>
        <h3 className="mt-3 text-lg font-extrabold capitalize text-white">{subject.name}</h3>
        <p className="mt-1 text-xs text-white/75">
          {contentCount > 0 ? `${contentCount} item${contentCount !== 1 ? "s" : ""}` : "Start learning"}
        </p>
        <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-semibold text-white/90">
          Open lessons
          <ArrowRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </button>
  );
}

/** Student home — desktop (.exe) parity with native mobile StudentDashboardScreen. */
export default function StudentHomeMobile() {
  usePageTitle("Home");
  const [, setLocation] = useLocation();
  const [portalUser, setPortalUser] = useState(() => getUser());
  const includeAbacus = hasAbacusAccess(portalUser);

  useEffect(() => {
    void fetchAuthUser().then((user) => {
      if (user && typeof user === "object") setPortalUser(user as ReturnType<typeof getUser>);
    });
  }, []);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [bootstrap, setBootstrap] = useState<Awaited<ReturnType<typeof fetchDashboardBootstrap>>>(null);
  const [profile, setProfile] = useState<StudentGamificationProfile | null>(null);
  const [ottVideos, setOttVideos] = useState<TeacherOttVideo[]>([]);
  const [ottLoading, setOttLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const [data, serverProfile, streakPing, ottCatalog] = await Promise.all([
        fetchDashboardBootstrap({ force: isRefresh }),
        fetchGamificationProfile(),
        pingStudyStreak(),
        fetchStudentOttCatalog().catch(() => [] as TeacherOttVideo[]),
      ]);

      if (!data) {
        setError("Could not load your dashboard. Try again.");
        setBootstrap(null);
        setProfile(null);
        return;
      }

      const streak =
        streakPing?.current ??
        data.studyStreak?.count ??
        (data.user?.studyStreak as { current?: number } | undefined)?.current ??
        0;
      const longest =
        streakPing?.longest ??
        (data.user?.studyStreak as { longest?: number } | undefined)?.longest ??
        streak;

      const computed = computeGamificationProfile({
        overallProgress: Number(data.user?.overallProgress ?? 0),
        streak,
        longestStreak: longest,
        examResultCount: data.stats?.examResultCount ?? 0,
        quizCount: serverProfile?.quizzesPassed ?? data.stats?.quizCount ?? 0,
        completedTodos: Math.min(data.stats?.quizCount ?? 0, 5),
        totalTodos: 5,
      });

      setBootstrap(data);
      setProfile(mergeGamificationProfile(computed, serverProfile));
      setOttVideos(ottCatalog);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setLoading(false);
      setOttLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const displayName = studentFirstName(
    String(bootstrap?.user?.fullName || "") || undefined,
  );
  const studentCaption = bootstrap?.user?.educationStream
    ? `${String(bootstrap.user.educationStream)} — learn, practice & earn rewards`
    : "Student — learn, practice & earn rewards";

  const subjects = (bootstrap?.subjects ?? []) as DashboardSubject[];
  const overallProgress = Number(bootstrap?.user?.overallProgress ?? 0);

  const subjectCards = useMemo(
    () =>
      subjects.slice(0, 6).map((s) => ({
        subject: s,
        progress: typeof overallProgress === "number" ? Math.round(overallProgress) : 0,
      })),
    [subjects, overallProgress],
  );

  const { myPrograms, unsubscribedPrograms } = useMemo(() => {
    const studentScope = buildStudentProductScope(bootstrap);
    const fromScope = assignedProductsFromScope(studentScope);
    // Wait for bootstrap before injecting Abacus — otherwise the bundled static
    // poster flashes for ~1s until the API posterUrl arrives.
    const showAbacus = includeAbacus && bootstrap != null;

    const assigned = sortLicensedProductsByCatalogOrder(
      withLmsAbacusAssignedProducts(fromScope, showAbacus),
    );

    return buildDashboardProgramTiles(
      assigned,
      (productCode) => openLicensedProgram("student", productCode, setLocation),
      {
        includeAbacus: showAbacus,
        activeCatalogProducts: bootstrap?.productScope?.catalogProducts ?? null,
      },
    );
  }, [bootstrap, includeAbacus, setLocation]);

  const handleLogout = () => {
    localStorage.removeItem("authToken");
    localStorage.removeItem("user");
    setLocation("/auth/login");
  };

  const openSubject = (subject: DashboardSubject) => {
    const subjectId = String(subject.id || subject._id || "").trim();
    if (subjectId) {
      setLocation(`/subject/${subjectId}`);
      return;
    }
    setLocation("/learning-paths");
  };

  if (loading && !bootstrap) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2"
          style={{ borderColor: "var(--m-border)", borderTopColor: "var(--m-accent)" }}
        />
      </div>
    );
  }

  if (error && !bootstrap) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 px-6 text-center">
        <CloudOff className="h-10 w-10" style={{ color: "var(--m-text-muted)" }} />
        <p style={{ color: "var(--m-text-muted)" }}>{error}</p>
        <button
          type="button"
          className="rounded-full px-5 py-2.5 text-sm font-bold text-white"
          style={{ background: "var(--m-primary, #0B1F3A)" }}
          onClick={() => void load()}
        >
          Try again
        </button>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div
          className="h-8 w-8 animate-spin rounded-full border-2"
          style={{ borderColor: "var(--m-border)", borderTopColor: "var(--m-accent)" }}
        />
      </div>
    );
  }

  return (
    <div className="vd-content scroll-pb-32 px-4 pb-32 pt-3 sm:px-6">
      <div className="relative flex items-center justify-between">
        <ViswamLogo size="sm" showCompany={false} variant="dark" className="max-w-[168px] z-[2]" />
        <div className="z-[2] flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load(true)}
            disabled={refreshing}
            aria-label="Refresh dashboard"
            className="flex h-9 w-9 items-center justify-center rounded-full border"
            style={{ background: "var(--m-surface)", borderColor: "var(--m-border)", color: "var(--m-text)" }}
          >
            <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
          </button>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="flex h-9 w-9 items-center justify-center rounded-full border"
            style={{ background: "var(--m-surface)", borderColor: "var(--m-border)", color: "var(--m-text)" }}
          >
            <LogOut className="h-5 w-5" />
          </button>
        </div>
      </div>

      <h1 className="mt-2 text-[22px] font-extrabold leading-tight" style={{ color: "var(--m-text)" }}>
        {formatWelcomeGreeting(displayName)}
      </h1>
      <p className="text-[13px]" style={{ color: "var(--m-text-muted)" }}>
        {studentCaption}
      </p>

      <div
        className="relative mt-4 overflow-hidden rounded-2xl p-5"
        style={{ background: "linear-gradient(135deg, #0B1F3A 0%, #153456 50%, #1e4a7a 100%)" }}
      >
        <p className="text-sm leading-relaxed" style={{ color: "rgba(255,255,255,0.8)" }}>
          {bootstrap?.user?.educationStream
            ? `${String(bootstrap.user.educationStream)} journey`
            : "Personalized journey"}{" "}
          — complete lessons, earn XP, and climb the leaderboard.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/learning-paths">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2.5 text-[13px] font-bold" style={{ color: "#0B1F3A" }}>
              <Play className="h-4 w-4" />
              Continue learning
            </span>
          </Link>
          <Link href="/student-exams">
            <span className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2.5 text-[13px] font-semibold text-white" style={{ borderColor: "rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.12)" }}>
              <Trophy className="h-4 w-4" />
              Online exams
            </span>
          </Link>
        </div>
        <div
          className="mt-5 rounded-xl border p-4"
          style={{ borderColor: "rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.1)" }}
        >
          <div className="flex items-center gap-1.5">
            <Flag className="h-4 w-4 text-amber-400" />
            <span className="text-[13px] font-semibold text-white/90">Today&apos;s goal</span>
          </div>
          <p className="mt-1.5 text-[28px] font-extrabold text-white">{profile.dailyGoalPercent}%</p>
          <p className="text-xs text-white/70">
            {profile.dailyGoalCompleted} of {profile.dailyGoalTotal} tasks complete
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-amber-400"
              style={{ width: `${Math.min(profile.dailyGoalPercent, 100)}%` }}
            />
          </div>
        </div>
      </div>

      <div className="mt-4">
        <GamificationStrip profile={profile} />
      </div>

      {myPrograms.length > 0 ? (
        <section className="mt-6">
          <div className="mb-2.5 px-1">
            <h2 className="text-lg font-extrabold" style={{ color: "var(--m-text)" }}>
              {MY_PROGRAMS_LABEL}
            </h2>
            <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
              Licensed programs for your school
            </p>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-4 scroll-pb-4">
            {myPrograms.map((tile) => (
              <button
                key={tile.key}
                type="button"
                onClick={tile.onPress}
                className="w-[132px] shrink-0 text-left"
              >
                <div
                  className="relative flex h-[168px] items-center justify-center overflow-hidden rounded-xl"
                  style={{ background: tile.gradient }}
                >
                  {tile.image ? (
                    <img src={tile.image} alt="" className="h-full w-full object-contain p-2" />
                  ) : (
                    <tile.icon className="h-8 w-8 text-white/90" />
                  )}
                </div>
                <div className="mt-2 line-clamp-2 text-[13px] font-bold" style={{ color: "var(--m-text)" }}>
                  {tile.name}
                </div>
                <div className="line-clamp-2 text-[11px]" style={{ color: "var(--m-text-muted)" }}>
                  {tile.subtitle}
                </div>
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {unsubscribedPrograms.length > 0 ? (
        <section className="mt-6">
          <div className="mb-2.5 px-1">
            <h2 className="text-lg font-extrabold" style={{ color: "var(--m-text)" }}>
              {CENTURY_SKILLS_LABEL}
            </h2>
            <p className="text-xs" style={{ color: "var(--m-text-muted)" }}>
              {CENTURY_SKILLS_SUBTITLE}
            </p>
          </div>
          <div className="flex gap-3 overflow-x-auto pb-4 scroll-pb-4">
            {unsubscribedPrograms.map((tile) => (
              <div
                key={tile.key}
                className="w-[132px] shrink-0 text-left"
                style={{ opacity: 0.45 }}
              >
                <div
                  className="relative flex h-[168px] items-center justify-center overflow-hidden rounded-xl"
                  style={{ background: tile.gradient }}
                >
                  {tile.image ? (
                    <img src={tile.image} alt="" className="h-full w-full object-contain p-2" />
                  ) : (
                    <tile.icon className="h-8 w-8 text-white/90" />
                  )}
                  <div
                    className="absolute right-2 top-2 z-10 flex h-6 w-6 items-center justify-center rounded-full"
                    style={{ background: "rgba(0,0,0,0.45)" }}
                  >
                    <Lock className="h-3 w-3 text-white" />
                  </div>
                </div>
                <div className="mt-2 line-clamp-2 text-[13px] font-bold" style={{ color: "var(--m-text)" }}>
                  {tile.name}
                </div>
                <div className="line-clamp-2 text-[11px]" style={{ color: "var(--m-text-muted)" }}>
                  {tile.subtitle}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-6 px-1">
        <h2 className="text-lg font-extrabold" style={{ color: "var(--m-text)" }}>
          Your subjects
        </h2>
        <p className="mt-1 text-[13px]" style={{ color: "var(--m-text-muted)" }}>
          Each subject is your personal learning app
        </p>
      </div>

      {subjectCards.length > 0 ? (
        <div className="mt-3 space-y-3">
          {subjectCards.map(({ subject, progress }) => (
            <SubjectCard
              key={String(subject.id || subject._id || subject.name)}
              subject={subject}
              progress={progress}
              onPress={() => openSubject(subject)}
            />
          ))}
        </div>
      ) : (
        <div
          className="mt-3 flex flex-col items-center gap-2 rounded-xl border p-8 text-center"
          style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
        >
          <BookOpen className="h-8 w-8" style={{ color: "var(--m-text-muted)" }} />
          <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
            No subjects assigned yet
          </p>
        </div>
      )}

      <StudentDashboardOttSection videos={ottVideos} loading={ottLoading} />

      {bootstrap?.stats ? (
        <div
          className="mt-6 flex rounded-xl border py-4"
          style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
        >
          <div className="flex flex-1 flex-col items-center">
            <span className="text-[22px] font-extrabold" style={{ color: "var(--m-primary, #0B1F3A)" }}>
              {bootstrap.stats.subjectCount ?? 0}
            </span>
            <span className="mt-0.5 text-xs" style={{ color: "var(--m-text-muted)" }}>
              Subjects
            </span>
          </div>
          <div className="w-px" style={{ background: "var(--m-border)" }} />
          <div className="flex flex-1 flex-col items-center">
            <span className="text-[22px] font-extrabold" style={{ color: "var(--m-primary, #0B1F3A)" }}>
              {bootstrap.stats.totalContent ?? 0}
            </span>
            <span className="mt-0.5 text-xs" style={{ color: "var(--m-text-muted)" }}>
              Resources
            </span>
          </div>
          <div className="w-px" style={{ background: "var(--m-border)" }} />
          <div className="flex flex-1 flex-col items-center">
            <span className="text-[22px] font-extrabold" style={{ color: "var(--m-primary, #0B1F3A)" }}>
              {bootstrap.stats.quizCount ?? 0}
            </span>
            <span className="mt-0.5 text-xs" style={{ color: "var(--m-text-muted)" }}>
              Quizzes
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
