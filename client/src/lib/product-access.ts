export type AvailableProducts = {
  viswam: boolean;
  abacus: boolean;
};

export type ProductChoice = 'viswam' | 'abacus';

const STORAGE_KEY = 'activeProduct';

export function getAvailableProducts(user?: {
  availableProducts?: AvailableProducts;
  productLine?: string;
} | null): AvailableProducts {
  if (user?.availableProducts) return user.availableProducts;
  if (user?.productLine === 'ABACUS') return { viswam: false, abacus: true };
  return { viswam: true, abacus: false };
}

export function getStoredProductChoice(): ProductChoice | null {
  if (typeof window === 'undefined') return null;
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw === 'viswam' || raw === 'abacus' ? raw : null;
}

export function setStoredProductChoice(choice: ProductChoice) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, choice);
  localStorage.setItem('productLine', choice === 'abacus' ? 'ABACUS' : 'VISWAM');
}

export function clearStoredProductChoice() {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem('productLine');
}

/** Clear the last portal pick so the chooser screen appears again. */
export function prepareForProductChooser() {
  clearStoredProductChoice();
}

export function hasAbacusAccess(
  user?: { role?: string; availableProducts?: AvailableProducts; productLine?: string } | null,
): boolean {
  if (!user || !['student', 'teacher'].includes(user.role || '')) return false;
  return getAvailableProducts(user).abacus;
}

export function hasViswamAccess(
  user?: { role?: string; availableProducts?: AvailableProducts; productLine?: string } | null,
): boolean {
  if (!user || !['student', 'teacher'].includes(user.role || '')) return false;
  return getAvailableProducts(user).viswam;
}

/** @deprecated Use hasAbacusAccess — kept for older call sites. */
export function needsProductChooser(
  user?: { role?: string; availableProducts?: AvailableProducts } | null,
): boolean {
  return hasAbacusAccess(user) && hasViswamAccess(user);
}

export function abacusDashboardPath(role?: string): string {
  return role === 'teacher' ? '/abacus/teacher' : '/abacus/student';
}

export function viswamDashboardPath(role?: string): string {
  if (role === 'teacher') return '/teacher/dashboard';
  return '/dashboard';
}

/** Where to send user right after login (or on app open). */
export function resolvePostLoginPath(
  user: { role?: string; availableProducts?: AvailableProducts; productLine?: string },
  explicitChoice?: ProductChoice | null,
): string {
  const role = user.role || 'student';
  if (role === 'super-admin') return '/super-admin/dashboard';
  if (role === 'admin') return '/admin/dashboard';

  const ap = getAvailableProducts(user);
  if (!ap.viswam && ap.abacus) return abacusDashboardPath(role);
  return viswamDashboardPath(role);
}
