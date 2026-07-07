const SPECIAL_CHARS = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/;

export type PasswordStrength = 'Weak' | 'Medium' | 'Strong';

export function validatePassword(password: string): { valid: boolean; errors: string[] } {
  const pwd = String(password || '');
  const errors: string[] = [];

  if (pwd.length < 8) errors.push('At least 8 characters');
  if (!/[A-Z]/.test(pwd)) errors.push('One uppercase letter');
  if (!/[a-z]/.test(pwd)) errors.push('One lowercase letter');
  if (!/[0-9]/.test(pwd)) errors.push('One number');
  if (!SPECIAL_CHARS.test(pwd)) errors.push('One special character');

  return { valid: errors.length === 0, errors };
}

export function passwordStrength(password: string): PasswordStrength {
  const pwd = String(password || '');
  if (!pwd) return 'Weak';

  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (pwd.length >= 12) score += 1;
  if (/[A-Z]/.test(pwd)) score += 1;
  if (/[a-z]/.test(pwd)) score += 1;
  if (/[0-9]/.test(pwd)) score += 1;
  if (SPECIAL_CHARS.test(pwd)) score += 1;

  if (score >= 5) return 'Strong';
  if (score >= 3) return 'Medium';
  return 'Weak';
}

export function strengthColor(strength: PasswordStrength): string {
  if (strength === 'Strong') return 'bg-emerald-500';
  if (strength === 'Medium') return 'bg-amber-500';
  return 'bg-red-500';
}
