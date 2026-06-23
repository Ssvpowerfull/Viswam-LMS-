import { useAuth } from '@/src/lib/auth';
import { superAdminIsOwner } from '@/src/lib/super-admin-access';
import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';

export default function SuperAdminAccountTab() {
  const { user } = useAuth();

  return (
    <StreamingAccountScreen
      audience="super-admin"
      fallbackName="Super Admin"
      roleCaption={superAdminIsOwner(user) ? 'Platform owner' : 'Super admin operator'}
      signOutRedirect="/login"
    />
  );
}
