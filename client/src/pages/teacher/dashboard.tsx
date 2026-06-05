import { usePageTitle } from "@/hooks/use-page-title";
import { TeacherPortalHome } from "@/components/teacher/TeacherPortalHome";

/** Clean teacher portal — product-scoped content across web, mobile WebView, and desktop EXE. */
export default function TeacherDashboard() {
  usePageTitle("Teacher Portal");
  return <TeacherPortalHome />;
}
