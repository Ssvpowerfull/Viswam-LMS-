import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthUser } from './api';
import { clearProductLine, setProductLine } from './api';
import { isAbacusUser } from './abacus-auth';
import { matchPlatformProduct } from './product-catalog';

export type AvailableProducts = {
  viswam: boolean;
  abacus: boolean;
};

export type ProductChoice = 'viswam' | 'abacus';

const STORAGE_KEY = 'activeProduct';

function normalizeCode(code: string): string {
  return String(code || '').trim().toUpperCase();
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

function isAbacusCode(code: string): boolean {
  const normalized = normalizeCode(code);
  return normalized === 'ABACUS' || /ABACUS/.test(normalized);
}

export function getAvailableProducts(user?: AuthUser | null): AvailableProducts {
  const role = user?.role;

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

  const codes = [...new Set((user?.productCodes || []).map(normalizeCode).filter(Boolean))];
  if (codes.length) {
    const hasAbacus = codes.some(isAbacusCode);
    return ensureLearnerOttAccess({ viswam: true, abacus: hasAbacus }, role);
  }

  if (user?.productLine === 'ABACUS') {
    return ensureLearnerOttAccess({ viswam: true, abacus: true }, role);
  }
  return ensureLearnerOttAccess({ viswam: true, abacus: false }, role);
}

export async function getStoredProductChoice(): Promise<ProductChoice | null> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  return raw === 'viswam' || raw === 'abacus' ? raw : null;
}

export async function setStoredProductChoice(choice: ProductChoice): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, choice);
  await setProductLine(choice === 'abacus' ? 'ABACUS' : 'VISWAM');
}

export async function clearStoredProductChoice(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
  await clearProductLine();
}

/** Clear the last portal pick so the chooser screen appears again. */
export async function prepareForProductChooser(): Promise<void> {
  await clearStoredProductChoice();
}

function isEelProductCode(code?: string | null): boolean {
  const catalog = matchPlatformProduct(code || undefined, '');
  if (catalog?.key === 'eel') return true;
  const normalized = normalizeCode(code || '');
  return normalized === 'EEL' || normalized.startsWith('EEL_');
}

/**
 * OMR is for schools licensed for a product other than EEL.
 * Missing product codes stay eligible so older accounts keep the current screens.
 */
export function schoolHasOmrAccess(user?: { productCodes?: string[] | null } | null): boolean {
  const codes = [...new Set((user?.productCodes || []).map(normalizeCode).filter(Boolean))];
  if (!codes.length) return true;
  return codes.some((code) => !isEelProductCode(code));
}

export function hasAbacusAccess(user?: AuthUser | null): boolean {
  if (!user || !['student', 'teacher'].includes(user.role)) return false;
  if (isAbacusUser(user)) return true;
  if (typeof user.availableProducts?.abacus === 'boolean') {
    return user.availableProducts.abacus;
  }
  return getAvailableProducts(user).abacus;
}

/** Center tab / home header Abacus — hidden; Abacus opens from My Programs. */
export function shouldShowAbacusPortalEntry(_user?: AuthUser | null): boolean {
  return false;
}

/** Teacher LMS Classes - About Abacus + Abacus tab (super-admin per-teacher toggle). */
export function showTeacherLmsAbacusFeatures(user?: AuthUser | null): boolean {
  return user?.role === 'teacher' && isLmsAbacusEmbed(user);
}

/** Student LMS Learn - About Abacus + Abacus tab. */
export function showStudentLmsAbacusFeatures(user?: AuthUser | null): boolean {
  return user?.role === 'student' && isLmsAbacusEmbed(user);
}

/** Logged in via Abacus credentials or ABACUS product line - full Abacus portal. */
export function isStandaloneAbacusPortal(user?: AuthUser | null): boolean {
  return isAbacusUser(user);
}

/** Viswam LMS user with Abacus product - practice-only embed via center navbar button. */
export function isLmsAbacusEmbed(user?: AuthUser | null): boolean {
  if (!user || !['student', 'teacher'].includes(user.role)) return false;
  return hasAbacusAccess(user) && !isAbacusUser(user);
}

export function hasViswamAccess(user?: AuthUser | null): boolean {
  if (!user || !['student', 'teacher'].includes(user.role)) return false;
  return getAvailableProducts(user).viswam;
}

/** @deprecated Use hasAbacusAccess - kept for older call sites. */
export function needsProductChooser(user?: AuthUser | null): boolean {
  return hasAbacusAccess(user) && hasViswamAccess(user);
}

export function abacusHomePath(role?: string, user?: AuthUser | null): string {
  if (isLmsAbacusEmbed(user)) {
    return role === 'teacher' ? '/teacher/abacus' : '/student/abacus';
  }
  if (isStandaloneAbacusPortal(user)) {
    return role === 'teacher' ? '/abacus/teacher' : '/abacus/student';
  }
  if (role === 'teacher') return '/abacus/teacher/practice';
  return '/abacus/student/practice';
}

export function viswamHomePath(role?: string): string {
  if (role === 'teacher') return '/teacher';
  return '/student';
}

export function studentCompleteProfilePath(): string {
  return '/student/complete-profile';
}

export function needsProfileCompletion(user?: AuthUser | null): boolean {
  if (!user || user.role !== 'student') return false;
  return user.firstLogin === true && user.profileCompleted !== true;
}

/** Sync post-login route - prefer this so login does not await a no-op Promise. */
export function resolvePostLoginPathSync(user: AuthUser): string {
  const role = user.role;
  if (role === 'super-admin') return '/super-admin/(tabs)';
  if (role === 'admin') return '/admin';

  if (role === 'student' || role === 'teacher') {
    if (needsProfileCompletion(user)) return studentCompleteProfilePath();
    if (isStandaloneAbacusPortal(user)) return abacusHomePath(role, user);
    return viswamHomePath(role);
  }
  return viswamHomePath(role);
}

export async function resolvePostLoginPath(user: AuthUser): Promise<string> {
  return resolvePostLoginPathSync(user);
}
