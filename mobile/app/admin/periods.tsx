import { WebAppScreen } from '@/src/components/WebAppScreen';
import { ADMIN_WEB_ROUTES } from '@/src/lib/web-routes';

export default function AdminPeriods() {
  return <WebAppScreen webPath={ADMIN_WEB_ROUTES.periods} showBack={false} />;
}
