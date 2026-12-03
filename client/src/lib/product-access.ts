import { getUser } from '@/lib/auth-utils';
import { isAbacusUser } from '@/lib/abacus-auth';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import { matchPlatformProductCatalog } from '@/lib/product-catalog-match';

export type AvailableProducts = {
  viswam: boolean;
  abacus: boolean;
};

export type ProductChoice = 'viswam' | 'abacus';

const STORAGE_KEY = 'activeProduct';

function readAvailableProductsFromToken(): AvailableProducts | null {
  if (typeof window === 'undefined') return null;
  try {
    const token = localStorage.getItem('authToken');
    if (!token) return null;
    const body = token.split('.')[1];
    if (!body) return null;
    const base64 = body.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(base64)
        .split('')
        .map((c) => `%${(`00${c.charCodeAt(0).toString(16)}`).slice(-2)}`)
        .join(''),
    );
    const payload = JSON.parse(json) as { availableProducts?: AvailableProducts };
    if (
      payload.availableProducts &&
      typeof payload.availableProducts.abacus === 'boolean'
    ) {
      return payload.availableProducts;
    }
  } catch {
    /* ignore */
  }
  return null;
}

/** User + role for portal access checks (localStorage fallbacks). */
export function resolvePortalUser(): {
  role?: string;
  availableProducts?: AvailableProducts;
  productLine?: string;
  productCodes?: string[];
  licensedProductCode?: string;
} | null {
  const stored = getUser();
  const roleFromStorage =
    typeof window !== 'undefined' ? localStorage.getItem('userRole') || undefined : undefined;
  if (!stored) {
    return roleFromStorage ? { role: roleFromStorage } : null;
  }
  if (!stored.role && roleFromStorage) {
    return { ...stored, role: roleFromStorage };
  }
  return stored;
}

function mergeProductAccess(...sources: (AvailableProducts | null | undefined)[]): AvailableProducts {
  let viswam = false;
  let abacus = false;
  for (const s of sources) {
    if (!s) continue;
    if (s.viswam) viswam = true;
    if (s.abacus) abacus = true;
  }
  return { viswam, abacus };
}

function ensureLearnerOttAccess(
  ap: AvailableProducts,
  role?: string,
): AvailableProducts {
  if (role === 'student' || role === 'teacher') {
    return { ...ap, viswam: true };
  }
  return ap;
}

export function getAvailableProducts(user?: {
  availableProducts?: AvailableProducts;
  productLine?: string;
  productCodes?: string[];
  licensedProductCode?: string;
  role?: string;
} | null): AvailableProducts {
  const role = user?.role;
  const fromToken = readAvailableProductsFromToken();

  if (user?.availableProducts != null) {
    return ensureLearnerOttAccess(
      {
        viswam: user.availableProducts.viswam !== false,
        abacus: user.availableProducts.abacus === true,
      },
      role,
    );
  }

  if (isAbacusUser(user)) {
    return ensureLearnerOttAccess({ viswam: true, abacus: true }, role);
  }

  const codes = [
    ...new Set(
      (user?.productCodes || [])
        .map((c) => String(c || '').trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
  if (codes.length) {
    const hasAbacus = codes.some((c) => c === 'ABACUS' || /ABACUS/.test(c));
    return ensureLearnerOttAccess(
      mergeProductAccess({ viswam: true, abacus: hasAbacus }, fromToken),
      role,
    );
  }

  const licensed = String(user?.licensedProductCode || '').trim().toUpperCase();
  if (licensed === 'ABACUS' || /ABACUS/.test(licensed)) {
    return ensureLearnerOttAccess(
      mergeProductAccess({ viswam: true, abacus: true }, fromToken),
      role,
    );
  }
  if (licensed && !/ABACUS/.test(licensed)) {
    return ensureLearnerOttAccess(
      mergeProductAccess({ viswam: true, abacus: false }, fromToken),
      role,
    );
  }

  if (fromToken) return ensureLearnerOttAccess(fromToken, role);

  if (user?.productLine === 'ABACUS') {
    return ensureLearnerOttAccess({ viswam: true, abacus: true }, role);
  }
  return ensureLearnerOttAccess({ viswam: true, abacus: false }, role);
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

function normalizeProductCode(code?: string | null): string {
  return String(code || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

function isEelProductCode(code?: string | null): boolean {
  const catalog = matchPlatformProductCatalog(code || '', '');
  if (catalog?.key === 'eel') return true;
  const normalized = normalizeProductCode(code);
  return normalized === 'EEL' || normalized.startsWith('EEL_');
}

/**
 * OMR is for schools licensed for a product other than EEL.
 * Missing product codes stay eligible so older accounts keep the current screens.
 */
export function schoolHasOmrAccess(
  user?: { productCodes?: string[] | null } | null,
): boolean {
  const codes = [
    ...new Set((user?.productCodes || []).map((code) => normalizeProductCode(code)).filter(Boolean)),
  ];
  if (!codes.length) return true;
  return codes.some((code) => !isEelProductCode(code));
}

export function hasAbacusAccess(
  user?: {
    role?: string;
    availableProducts?: AvailableProducts;
    productLine?: string;
    productCodes?: string[];
    licensedProductCode?: string;
  } | null,
): boolean {
  const resolved = user ?? resolvePortalUser();
  const role =
    resolved?.role ||
    (typeof window !== 'undefined' ? localStorage.getItem('userRole') : null) ||
    '';
  if (!['student', 'teacher'].includes(role)) return false;
  if (typeof resolved?.availableProducts?.abacus === 'boolean') {
    return resolved.availableProducts.abacus;
  }
  if (isAbacusUser(resolved)) return true;
  return getAvailableProducts(resolved ? { ...resolved, role } : { role }).abacus;
}

/** Logged in via Abacus credentials — full `/abacus/*` portal. */
export function isStandaloneAbacusPortal(
  user?: Parameters<typeof hasAbacusAccess>[0],
): boolean {
  return isAbacusUser(user ?? resolvePortalUser());
}

/** Viswam LMS user with per-person Abacus access (super-admin toggle). */
export function isLmsAbacusEmbed(
  user?: Parameters<typeof hasAbacusAccess>[0],
): boolean {
  const resolved = user ?? resolvePortalUser();
  const role =
    resolved?.role ||
    (typeof window !== 'undefined' ? localStorage.getItem('userRole') : null) ||
    '';
  if (!['student', 'teacher'].includes(role)) return false;
  return hasAbacusAccess(resolved ? { ...resolved, role } : { role }) && !isAbacusUser(resolved);
}

/** Teacher LMS My Classes — About Abacus + Abacus tab (super-admin per-teacher toggle). */
export function showTeacherLmsAbacusFeatures(
  user?: Parameters<typeof hasAbacusAccess>[0],
): boolean {
  const resolved = user ?? resolvePortalUser();
  const role = resolved?.role || '';
  return role === 'teacher' && isLmsAbacusEmbed(resolved);
}

/** Student LMS Abacus tab. */
export function showStudentLmsAbacusFeatures(
  user?: Parameters<typeof hasAbacusAccess>[0],
): boolean {
  const resolved = user ?? resolvePortalUser();
  const role = resolved?.role || '';
  return role === 'student' && isLmsAbacusEmbed(resolved);
}

/**
 * Center tab / home header Abacus — hidden for LMS; Abacus opens from My Programs.
 * Standalone Abacus portal logins still use Abacus chrome, not this Viswam navbar entry.
 */
export function shouldShowAbacusPortalEntry(
  _user?: Parameters<typeof hasAbacusAccess>[0],
): boolean {
  return false;
}

export function hasViswamAccess(
  user?: {
    role?: string;
    availableProducts?: AvailableProducts;
    productLine?: string;
    productCodes?: string[];
  } | null,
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

export function abacusDashboardPath(role?: string, user?: Parameters<typeof hasAbacusAccess>[0]): string {
  const resolved = user ?? resolvePortalUser();
  if (isLmsAbacusEmbed(resolved)) {
    return role === 'teacher'
      ? LMS_ABACUS_ROUTES.teacher.hub
      : LMS_ABACUS_ROUTES.student.hub;
  }
  return '/abacus/practice';
}

export function abacusPortalHomePath(role?: string, user?: Parameters<typeof hasAbacusAccess>[0]): string {
  const resolved = user ?? resolvePortalUser();
  if (isStandaloneAbacusPortal(resolved)) {
    return role === 'teacher' ? '/abacus/teacher' : '/abacus/student';
  }
  return abacusDashboardPath(role, resolved);
}

export function viswamDashboardPath(role?: string): string {
  if (role === 'teacher') return '/teacher/dashboard';
  return '/dashboard';
}

export function studentCompleteProfilePath(): string {
  return '/complete-profile';
}

export function needsProfileCompletion(
  user?: { role?: string; firstLogin?: boolean; profileCompleted?: boolean } | null,
): boolean {
  if (!user || user.role !== 'student') return false;
  return user.firstLogin === true && user.profileCompleted !== true;
}

/** Mark session as Abacus portal before navigating to `/abacus/*`. */
export function enterAbacusPortal(): void {
  setStoredProductChoice('abacus');
}

/** Mark session as Viswam LMS before navigating back from Abacus. */
export function enterViswamPortal(): void {
  setStoredProductChoice('viswam');
}

/** Switch to Abacus and return the dashboard path for the role. */
export function switchToAbacusPortal(role?: string): string {
  const resolved = resolvePortalUser();
  // Resolve path before mutating session — enterAbacusPortal() sets productLine=ABACUS,
  // which would make LMS embed users look like standalone and send them to /abacus/*.
  const path = abacusDashboardPath(role ?? resolved?.role, resolved);
  if (!isLmsAbacusEmbed(resolved)) {
    enterAbacusPortal();
  }
  return path;
}

/** Switch to Viswam LMS and return the dashboard path for the role. */
export function switchToViswamPortal(role?: string): string {
  enterViswamPortal();
  return viswamDashboardPath(role);
}

/** Where to send user right after login (or on app open). */
export function resolvePostLoginPath(
  user: {
    role?: string;
    availableProducts?: AvailableProducts;
    productLine?: string;
    firstLogin?: boolean;
    profileCompleted?: boolean;
  },
  explicitChoice?: ProductChoice | null,
): string {
  const role = user.role || "student";
  if (role === "super-admin") return "/super-admin/dashboard";
  if (role === "admin") return "/admin/dashboard";

  const ap = getAvailableProducts(user);

  if (role === 'student' || role === 'teacher') {
    if (needsProfileCompletion(user)) return studentCompleteProfilePath();
    if (isStandaloneAbacusPortal(user)) return abacusPortalHomePath(role, user);
    return viswamDashboardPath(role);
  }

  if (explicitChoice === "abacus" && ap.abacus) return abacusDashboardPath(role);
  if (explicitChoice === "viswam" && ap.viswam) return viswamDashboardPath(role);

  return viswamDashboardPath(role);
}
