import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthUser } from './api';
import { clearProductLine, setProductLine } from './api';

export type AvailableProducts = {
  viswam: boolean;
  abacus: boolean;
};

export type ProductChoice = 'viswam' | 'abacus';

const STORAGE_KEY = 'activeProduct';

function normalizeCode(code: string): string {
  return String(code || '').trim().toUpperCase();
}

export function getAvailableProducts(user?: AuthUser | null): AvailableProducts {
  if (user?.availableProducts) return user.availableProducts;

  const codes = [...new Set((user?.productCodes || []).map(normalizeCode).filter(Boolean))];
  if (codes.length) {
    const hasAbacus = codes.includes('ABACUS');
    const hasViswam = codes.some((code) => code !== 'ABACUS');
    return { viswam: hasViswam || !hasAbacus, abacus: hasAbacus };
  }

  if (user?.productLine === 'ABACUS') return { viswam: false, abacus: true };
  return { viswam: true, abacus: false };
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

export function hasAbacusAccess(user?: AuthUser | null): boolean {
  if (!user || !['student', 'teacher'].includes(user.role)) return false;
  return getAvailableProducts(user).abacus;
}

export function hasViswamAccess(user?: AuthUser | null): boolean {
  if (!user || !['student', 'teacher'].includes(user.role)) return false;
  return getAvailableProducts(user).viswam;
}

/** @deprecated Use hasAbacusAccess — kept for older call sites. */
export function needsProductChooser(user?: AuthUser | null): boolean {
  return hasAbacusAccess(user) && hasViswamAccess(user);
}

export function abacusHomePath(role?: string): `/abacus/${'teacher' | 'student'}` {
  if (role === 'teacher') return '/abacus/teacher';
  return '/abacus/student';
}

export function viswamHomePath(role?: string): string {
  if (role === 'teacher') return '/teacher';
  return '/student';
}

export async function resolvePostLoginPath(user: AuthUser): Promise<string> {
  const role = user.role;
  if (role === 'super-admin') return '/super-admin/(tabs)';
  if (role === 'admin') return '/admin';

  const ap = getAvailableProducts(user);
  if (!ap.viswam && ap.abacus) return abacusHomePath(role);
  return viswamHomePath(role);
}
