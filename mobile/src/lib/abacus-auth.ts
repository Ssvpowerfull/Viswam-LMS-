import type { AuthUser } from './api';
import { isAbacusLogin } from './abacus-api';

export function isAbacusUser(user?: AuthUser | null): boolean {
  if (user?.productLine === 'ABACUS') return true;
  const loginId = String(user?.username || user?.email || '');
  if (isAbacusLogin(loginId)) return true;
  return false;
}

export { abacusHomePath } from './product-access';
