import { WebAppScreen } from '@/src/components/WebAppScreen';
import { TEACHER_WEB_ROUTES } from '@/src/lib/web-routes';

export default function TeacherHome() {
  return <WebAppScreen webPath={TEACHER_WEB_ROUTES.home} showBack={false} />;
}
