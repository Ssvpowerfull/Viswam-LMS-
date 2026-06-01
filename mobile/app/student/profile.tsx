import { WebAppScreen } from '@/src/components/WebAppScreen';
import { STUDENT_WEB_ROUTES } from '@/src/lib/web-routes';

export default function StudentProfile() {
  return <WebAppScreen webPath={STUDENT_WEB_ROUTES.profile} showBack={false} />;
}
