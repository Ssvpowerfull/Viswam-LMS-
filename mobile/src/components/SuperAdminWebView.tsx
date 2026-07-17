import { LmsWebView } from '@/src/components/LmsWebView';

type Props = {
  /** Super-admin dashboard section to open on load. */
  restoreView?: string;
};

/** @deprecated Prefer `WebAppScreen` + `SUPER_ADMIN_WEB_MODULES` - kept for Abacus shortcut. */
export function SuperAdminWebView({ restoreView = 'dashboard' }: Props) {
  return (
    <LmsWebView webPath="/super-admin/dashboard" superAdminRestoreView={restoreView} />
  );
}
