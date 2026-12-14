import { Suspense, lazy, useEffect } from "react";
import { startOttProgressSync } from "@/lib/ott/progress-sync";
import { Switch, Route, useLocation, Redirect } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import { AppUpdateGate } from "@/components/AppUpdateGate";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DesktopAppTabBar, DesktopAppPageShell } from "@/components/desktop/DesktopAppTabBar";
import { AbacusDesktopTabBar } from "@/components/desktop/AbacusDesktopTabBar";
import StudentPageLoader from "@/components/student/StudentPageLoader";
import { applyDesktopAppShellClass } from "@/lib/desktop-app-shell";
import { ModuleUsageTracker } from "@/components/ModuleUsageTracker";
import { withOmrAccess } from "@/components/omr/OmrAccessGate";
const NotFound = lazy(() => import("@/pages/not-found"));
const Dashboard = lazy(() => import("./pages/dashboard"));
const LearningPaths = lazy(() => import("./pages/learning-paths"));
const PracticeTests = lazy(() => import("./pages/practice-tests"));
const Profile = lazy(() => import("./pages/profile"));
const Login = lazy(() => import("./pages/auth/login"));
const ProductChooser = lazy(() => import("./pages/product-chooser"));
const Register = lazy(() => import("./pages/auth/register"));
const AdminDashboard = lazy(() => import("./pages/admin/dashboard"));
const AdminSubjectContent = lazy(() => import("./pages/admin/subject-content"));
const AdminPeriodDetailPage = lazy(() => import("./pages/admin/period-detail"));
const TimetableManagementPage = lazy(() => import("./pages/admin/timetable"));
const TeacherDashboard = lazy(() => import("./pages/teacher/dashboard"));
const TeacherTimetablePage = lazy(() => import("./pages/teacher/timetable"));
const TeacherPeriodDetailPage = lazy(() => import("./pages/teacher/period-detail"));
const TeacherSubjectContent = lazy(() => import("./pages/teacher/subject-content"));
const VishwamEduContentPage = lazy(() => import("./pages/vishwam-edu-content"));
const SubjectContent = lazy(() => import("./pages/subject-content"));
import EduOTT from "./pages/edu-ott";
const EduOTTWatch = lazy(() => import("./pages/edu-ott-watch"));
const EduOTTSearch = lazy(() => import("./pages/edu-ott-search"));
const EduOTTCourse = lazy(() => import("./pages/edu-ott-course"));
const EduOTTDownloads = lazy(() => import("./pages/edu-ott-downloads"));
const EduOTTMyLearning = lazy(() => import("./pages/edu-ott-my-learning"));
const QuizPage = lazy(() => import("./pages/quiz"));
const SuperAdminDashboard = lazy(() => import("./pages/super-admin-dashboard"));
const SuperAdminSchoolWorkspace = lazy(() => import("./pages/super-admin-school-workspace"));
const Onboarding = lazy(() => import("./pages/onboarding"));
const Privacy = lazy(() => import("./pages/privacy"));
const Terms = lazy(() => import("./pages/terms"));
const Contact = lazy(() => import("./pages/contact"));
const TvApp = lazy(() => import("./tv/TvApp"));
const AbacusTeacherDashboard = lazy(() => import("./pages/abacus/teacher-dashboard"));
const AbacusStudentDashboard = lazy(() => import("./pages/abacus/student-dashboard"));
const AbacusHomePage = lazy(() => import("./pages/abacus/home"));
const AbacusPracticePage = lazy(() => import("./pages/abacus/practice"));
const AbacusPhysicalPracticePage = lazy(() => import("./pages/abacus/physical-practice"));
const AbacusAssessmentPage = lazy(() => import("./pages/abacus/assessment"));
const AbacusAssessmentResultsPage = lazy(() => import("./pages/abacus/assessment-results"));
const AbacusTeacherToolPage = lazy(() => import("./pages/abacus/teacher-tool"));
const AbacusPracticeResultsPage = lazy(() => import("./pages/abacus/practice-results"));
const AbacusResultsHistoryPage = lazy(() => import("./pages/abacus/results-history"));
const AbacusChangePasswordPage = lazy(() => import("./pages/abacus/change-password"));
const AbacusProfilePage = lazy(() => import("./pages/abacus/profile"));
const AbacusAboutPage = lazy(() => import("./pages/abacus/about"));
const AdminDownloadsPage = lazy(() => import("./pages/admin/downloads"));
const TeacherDownloadsPage = lazy(() => import("./pages/teacher/downloads"));
const AdminOmrResultsPage = withOmrAccess(lazy(() => import("./pages/admin/omr-results")));
const AdminOmrLeaderboardPage = withOmrAccess(lazy(() => import("./pages/admin/omr-leaderboard")));
const TeacherOmrResultsPage = withOmrAccess(lazy(() => import("./pages/teacher/omr-results")));
const TeacherOmrLeaderboardPage = withOmrAccess(lazy(() => import("./pages/teacher/omr-leaderboard")));
const TeacherOmrScannerPage = withOmrAccess(lazy(() => import("./pages/teacher/omr")));
const StudentOmrResultsPage = withOmrAccess(lazy(() => import("./pages/student/omr-results")));
const StudentOmrLeaderboardPage = withOmrAccess(lazy(() => import("./pages/student/omr-leaderboard")));
const StudentDailyDoseWordPage = lazy(() => import("./pages/student/daily-dose/word"));
const StudentDailyDoseQuestionPage = lazy(() => import("./pages/student/daily-dose/question"));
const StudentDailyDoseHubPage = lazy(() => import("./pages/student/daily-dose/index"));
const TeacherDailyDoseWordPage = lazy(() => import("./pages/teacher/daily-dose/word"));
const TeacherDailyDoseQuestionPage = lazy(() => import("./pages/teacher/daily-dose/question"));
const TeacherDailyDoseHubPage = lazy(() => import("./pages/teacher/daily-dose/index"));
const AdminDailyDoseWordPage = lazy(() => import("./pages/admin/daily-dose/word"));
const AdminDailyDoseQuestionPage = lazy(() => import("./pages/admin/daily-dose/question"));
const AdminDailyDoseHubPage = lazy(() => import("./pages/admin/daily-dose/index"));
const AdminLmsAbacusIndexPage = lazy(() => import("./pages/admin/lms-abacus-index"));
const AdminLmsAbacusAboutPage = lazy(() => import("./pages/admin/lms-abacus-about"));
const AdminLmsAbacusVideosPage = lazy(() => import("./pages/admin/lms-abacus-videos"));
const StudentExamsPage = lazy(() => import("./pages/student-exams"));
const StudentPeriodsPage = lazy(() => import("./pages/student-periods"));
const TeacherLmsAbacusIndexPage = lazy(() => import("./pages/teacher/lms-abacus-index"));
const TeacherLmsAbacusPracticeHubPage = lazy(() => import("./pages/teacher/lms-abacus-practice-hub"));
const TeacherLmsAbacusPracticeResultsPage = lazy(() => import("./pages/teacher/lms-abacus-practice-results"));
const TeacherLmsAbacusPracticePage = lazy(() => import("./pages/teacher/lms-abacus-practice"));
const TeacherLmsAbacusPhysicalPage = lazy(() => import("./pages/teacher/lms-abacus-physical"));
const TeacherLmsAbacusToolPage = lazy(() => import("./pages/teacher/lms-abacus-teacher-tool"));
const TeacherLmsAbacusAboutPage = lazy(() => import("./pages/teacher/lms-abacus-about"));
const TeacherLmsAbacusVideosPage = lazy(() => import("./pages/teacher/lms-abacus-videos"));
const TeacherLmsAbacusStudentsPage = lazy(() => import("./pages/teacher/lms-abacus-students"));
const TeacherLmsAbacusReportsPage = lazy(() => import("./pages/teacher/lms-abacus-reports"));
const StudentLmsAbacusIndexPage = lazy(() => import("./pages/student/lms-abacus-index"));
const StudentLmsAbacusPracticeHubPage = lazy(() => import("./pages/student/lms-abacus-practice-hub"));
const StudentLmsAbacusPracticeResultsPage = lazy(() => import("./pages/student/lms-abacus-practice-results"));
const StudentLmsAbacusPracticePage = lazy(() => import("./pages/student/lms-abacus-practice"));
const StudentLmsAbacusPhysicalPage = lazy(() => import("./pages/student/lms-abacus-physical"));
const StudentLmsAbacusAssessmentPage = lazy(() => import("./pages/student/lms-abacus-assessment"));
const StudentLmsAbacusAboutPage = lazy(() => import("./pages/student/lms-abacus-about"));
const StudentLmsAbacusVideosPage = lazy(() => import("./pages/student/lms-abacus-videos"));
const CompleteProfilePage = lazy(() => import("./pages/complete-profile"));
import { StudentProfileGate } from "@/components/auth/StudentProfileGate";
import { RoleRouteGate } from "@/components/auth/RoleRouteGate";

function RouteFallback() {
  const [location] = useLocation();
  const isStaffRoute =
    location.startsWith("/admin") ||
    location.startsWith("/super-admin") ||
    location.startsWith("/teacher");
  if (isStaffRoute) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="h-8 w-8 border-2 border-slate-300 border-t-slate-800 rounded-full animate-spin" />
      </div>
    );
  }
  const isAbacus = location.startsWith("/abacus");
  const isAuthRoute =
    location === "/" ||
    location === "/signin" ||
    location === "/login" ||
    location.startsWith("/auth/");
  return (
    <StudentPageLoader
      showNavigation={!isAbacus && !isAuthRoute}
      message="Loading page..."
    />
  );
}

function Router() {
  const [location] = useLocation();
  useEffect(() => {
    applyDesktopAppShellClass();
  }, [location]);

  return (
    <>
    {/* Central module-usage tracking: one instance, watching the router.
        Mounted outside StudentProfileGate so the gate's loading state cannot
        remount it and restart tracking. */}
    <ModuleUsageTracker />
    <StudentProfileGate>
    <RoleRouteGate>
    <Suspense fallback={<RouteFallback />}>
      <Switch>
      <Route path="/" component={Login} />
      <Route path="/login" component={Login} />
      <Route path="/complete-profile" component={CompleteProfilePage} />
      <Route path="/dashboard" component={Dashboard} />
      <Route path="/student/daily-dose/word" component={StudentDailyDoseWordPage} />
      <Route path="/student/daily-dose/question" component={StudentDailyDoseQuestionPage} />
      <Route path="/student/daily-dose" component={StudentDailyDoseHubPage} />
      <Route path="/student-exams" component={StudentExamsPage} />
      <Route path="/student/periods" component={StudentPeriodsPage} />
      <Route path="/learning-paths" component={LearningPaths} />
      <Route path="/tests" component={PracticeTests} />
      <Route path="/vishwam-edu-content" component={VishwamEduContentPage} />
      <Route path="/asli-prep-content" component={VishwamEduContentPage} />
      <Route path="/edu-ott" component={EduOTT} />
      <Route path="/edu-ott/watch/:id" component={EduOTTWatch} />
      <Route path="/edu-ott/search" component={EduOTTSearch} />
      <Route path="/edu-ott/course/:id" component={EduOTTCourse} />
      <Route path="/edu-ott/downloads" component={EduOTTDownloads} />
      <Route path="/edu-ott/my-learning" component={EduOTTMyLearning} />
      <Route path="/quiz/:id" component={QuizPage} />
      <Route path="/subject/:id" component={SubjectContent} />
      <Route path="/profile" component={Profile} />
      <Route path="/auth/login" component={Login} />
      <Route path="/choose-product" component={ProductChooser} />
      <Route path="/signin" component={Login} />
      <Route path="/auth/register" component={Register} />
      <Route path="/admin/dashboard" component={AdminDashboard} />
      <Route path="/admin/abacus/about" component={AdminLmsAbacusAboutPage} />
      <Route path="/admin/abacus/videos" component={AdminLmsAbacusVideosPage} />
      <Route path="/admin/abacus" component={AdminLmsAbacusIndexPage} />
      <Route path="/admin/downloads" component={AdminDownloadsPage} />
      <Route path="/admin/omr-results" component={AdminOmrResultsPage} />
      <Route path="/admin/omr-leaderboard" component={AdminOmrLeaderboardPage} />
      <Route path="/admin/daily-dose/word" component={AdminDailyDoseWordPage} />
      <Route path="/admin/daily-dose/question" component={AdminDailyDoseQuestionPage} />
      <Route path="/admin/daily-dose" component={AdminDailyDoseHubPage} />
      <Route path="/admin/period/:id" component={AdminPeriodDetailPage} />
      <Route path="/admin/subject/:id" component={AdminSubjectContent} />
      <Route path="/admin/timetable" component={TimetableManagementPage} />
      <Route path="/teacher/dashboard" component={TeacherDashboard} />
      <Route path="/teacher/abacus" component={TeacherLmsAbacusIndexPage} />
      <Route path="/teacher/abacus/students" component={TeacherLmsAbacusStudentsPage} />
      <Route path="/teacher/abacus/reports" component={TeacherLmsAbacusReportsPage} />
      <Route path="/teacher/abacus/practice/digital" component={TeacherLmsAbacusPracticePage} />
      <Route path="/teacher/abacus/practice/physical" component={TeacherLmsAbacusPhysicalPage} />
      <Route path="/teacher/abacus/practice/teacher-tool" component={TeacherLmsAbacusToolPage} />
      <Route path="/teacher/abacus/practice/results" component={TeacherLmsAbacusPracticeResultsPage} />
      <Route path="/teacher/abacus/practice" component={TeacherLmsAbacusPracticeHubPage} />
      <Route path="/teacher/abacus/videos" component={TeacherLmsAbacusVideosPage} />
      <Route path="/teacher/abacus/about" component={TeacherLmsAbacusAboutPage} />
      <Route path="/teacher/abacus/physical-practice">
        <Redirect to="/teacher/abacus/practice/physical" />
      </Route>
      <Route path="/teacher/abacus/teacher-tool">
        <Redirect to="/teacher/abacus/practice/teacher-tool" />
      </Route>
      <Route path="/student/abacus" component={StudentLmsAbacusIndexPage} />
      <Route path="/student/abacus/practice/digital" component={StudentLmsAbacusPracticePage} />
      <Route path="/student/abacus/practice/physical" component={StudentLmsAbacusPhysicalPage} />
      <Route path="/student/abacus/practice/assessment" component={StudentLmsAbacusAssessmentPage} />
      <Route path="/student/abacus/practice/results" component={StudentLmsAbacusPracticeResultsPage} />
      <Route path="/student/abacus/practice" component={StudentLmsAbacusPracticeHubPage} />
      <Route path="/student/abacus/videos" component={StudentLmsAbacusVideosPage} />
      <Route path="/student/abacus/about" component={StudentLmsAbacusAboutPage} />
      <Route path="/student/abacus/physical-practice">
        <Redirect to="/student/abacus/practice/physical" />
      </Route>
      <Route path="/student/abacus/assessment">
        <Redirect to="/student/abacus/practice/assessment" />
      </Route>
      <Route path="/teacher/downloads" component={TeacherDownloadsPage} />
      <Route path="/teacher/omr-results" component={TeacherOmrResultsPage} />
      <Route path="/teacher/omr-leaderboard" component={TeacherOmrLeaderboardPage} />
      <Route path="/teacher/omr" component={TeacherOmrScannerPage} />
      <Route path="/student/omr-results" component={StudentOmrResultsPage} />
      <Route path="/student/omr-leaderboard" component={StudentOmrLeaderboardPage} />
      <Route path="/teacher/daily-dose/word" component={TeacherDailyDoseWordPage} />
      <Route path="/teacher/daily-dose/question" component={TeacherDailyDoseQuestionPage} />
      <Route path="/teacher/daily-dose" component={TeacherDailyDoseHubPage} />
      <Route path="/teacher/period/:id" component={TeacherPeriodDetailPage} />
      <Route path="/teacher/timetable" component={TeacherTimetablePage} />
      <Route path="/teacher/subject/:id" component={TeacherSubjectContent} />
      <Route path="/abacus/teacher" component={AbacusTeacherDashboard} />
      <Route path="/abacus/student" component={AbacusStudentDashboard} />
      <Route path="/abacus/home" component={AbacusHomePage} />
      <Route path="/abacus/practice/results" component={AbacusPracticeResultsPage} />
      <Route path="/abacus/practice" component={AbacusPracticePage} />
      <Route path="/abacus/physical-practice" component={AbacusPhysicalPracticePage} />
      <Route path="/abacus/assessment/results" component={AbacusAssessmentResultsPage} />
      <Route path="/abacus/assessment" component={AbacusAssessmentPage} />
      <Route path="/abacus/teacher-tool" component={AbacusTeacherToolPage} />
      <Route path="/abacus/results" component={AbacusResultsHistoryPage} />
      <Route path="/abacus/change-password" component={AbacusChangePasswordPage} />
      <Route path="/abacus/profile" component={AbacusProfilePage} />
      <Route path="/abacus/about" component={AbacusAboutPage} />
      <Route path="/super-admin/dashboard" component={SuperAdminDashboard} />
      <Route path="/super-admin/schools/:id" component={SuperAdminSchoolWorkspace} />
      <Route path="/onboarding" component={Onboarding} />
      <Route path="/privacy" component={Privacy} />
      <Route path="/terms" component={Terms} />
      <Route path="/contact" component={Contact} />
      <Route path="/tv/login" component={TvApp} />
      <Route path="/tv/home" component={TvApp} />
      <Route path="/tv/ott" component={TvApp} />
      <Route path="/tv/downloads" component={TvApp} />
      <Route path="/tv" component={TvApp} />
      <Route component={NotFound} />
      </Switch>
    </Suspense>
    </RoleRouteGate>
    </StudentProfileGate>
    </>
  );
}

function App() {
  useEffect(startOttProgressSync, []);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <AppUpdateGate>
          <DesktopAppPageShell>
            <AppErrorBoundary>
              <Router />
            </AppErrorBoundary>
          </DesktopAppPageShell>
          <DesktopAppTabBar />
          <AbacusDesktopTabBar />
        </AppUpdateGate>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
