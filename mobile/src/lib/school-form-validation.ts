export const sanitizeSchoolCodeInput = (value: string) =>
  value
    .toUpperCase()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);

export const isValidSchoolCodeInput = (code: string) => {
  const c = sanitizeSchoolCodeInput(code);
  return c.length >= 2 && /^[A-Z][A-Z0-9_-]*$/.test(c);
};

export type SchoolCoreFields = {
  name?: string;
  username?: string;
  password?: string;
  schoolName?: string;
  schoolCode?: string;
  state?: string;
  city?: string;
  district?: string;
  zone?: string;
  requirePassword?: boolean;
};

export type SchoolValidationIssue = {
  message: string;
  section: 'admin' | 'school' | 'location';
};

export function validateSchoolCoreFields(
  fields: SchoolCoreFields,
): SchoolValidationIssue | null {
  if (!fields.name?.trim()) {
    return { message: 'Admin name is required.', section: 'admin' };
  }
  if (!fields.username?.trim()) {
    return { message: 'Username (login) is required.', section: 'admin' };
  }
  if (fields.requirePassword && !fields.password?.trim()) {
    return { message: 'Password is required for a new school.', section: 'admin' };
  }
  if (!fields.schoolName?.trim()) {
    return { message: 'School name is required.', section: 'school' };
  }
  if (!fields.schoolCode?.trim()) {
    return { message: 'School code is required (e.g. ABC_HIGH_SCHOOL).', section: 'school' };
  }
  if (!isValidSchoolCodeInput(fields.schoolCode)) {
    return {
      message:
        'School code must be at least 2 characters and start with a letter (e.g. ABC_HIGH_SCHOOL).',
      section: 'school',
    };
  }
  if (!fields.state?.trim() || !fields.district?.trim() || !fields.city?.trim() || !fields.zone?.trim()) {
    return {
      message: 'Fill in State, District, City, and Zone (required). Zone is the area name of the school.',
      section: 'location',
    };
  }
  return null;
}
