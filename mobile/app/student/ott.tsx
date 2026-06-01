import { WebAppScreen } from '@/src/components/WebAppScreen';
import { STUDENT_WEB_ROUTES } from '@/src/lib/web-routes';

export default function StudentOtt() {
  return <WebAppScreen webPath={STUDENT_WEB_ROUTES.ott} showBack={false} />;
}
