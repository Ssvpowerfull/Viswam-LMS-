import { navigateAppTo, resolveAppLoginPath } from '@/lib/app-navigation';
import { stopModuleUsageTracking } from '@/lib/module-usage-lifecycle';

export function abacusLogout() {
  // Stop tracking before the token goes away.
  stopModuleUsageTracking('logout');
  localStorage.removeItem('authToken');
  localStorage.removeItem('student');
  localStorage.removeItem('abacusUser');
  localStorage.removeItem('productLine');
  localStorage.removeItem('userRole');
  localStorage.removeItem('user');
  localStorage.removeItem('userEmail');
  navigateAppTo(resolveAppLoginPath());
}
