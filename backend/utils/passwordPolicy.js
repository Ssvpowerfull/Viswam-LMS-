const SPECIAL_CHARS = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/;

export function validatePasswordPolicy(password) {
  const pwd = String(password || '');
  const errors = [];

  if (pwd.length < 8) errors.push('Password must be at least 8 characters');
  if (!/[A-Z]/.test(pwd)) errors.push('Password must include an uppercase letter');
  if (!/[a-z]/.test(pwd)) errors.push('Password must include a lowercase letter');
  if (!/[0-9]/.test(pwd)) errors.push('Password must include a number');
  if (!SPECIAL_CHARS.test(pwd)) errors.push('Password must include a special character');

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function passwordStrengthLabel(password) {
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
