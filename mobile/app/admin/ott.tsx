import { WebAppScreen } from '@/src/components/WebAppScreen';
import { ADMIN_WEB_ROUTES } from '@/src/lib/web-routes';

export default function AdminOtt() {
  return <WebAppScreen webPath={ADMIN_WEB_ROUTES.ott} showBack={false} />;
}
