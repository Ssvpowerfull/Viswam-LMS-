import { Redirect } from 'expo-router';
import { SuperAdminPathsManager } from '@/src/components/super-admin/SuperAdminPathsManager';
import { superAdminCanAccessModule } from '@/src/lib/super-admin-access';
import { useAuth } from '@/src/lib/auth';

/** Super admin paths tab - folder structure + import from Viswam OTT & Content Studio. */
export default function SuperAdminPathsTab() {
  const { user } = useAuth();
  if (!superAdminCanAccessModule(user, 'subjects-and-content')) {
    return <Redirect href="/super-admin/(tabs)" />;
  }
  return <SuperAdminPathsManager />;
}
