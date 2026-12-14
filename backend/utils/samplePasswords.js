// HUI-014: passwords printed in the CSV templates shipped before this fix. Copies people already downloaded
// still contain them, so an unedited sample row must never become a real login.
const PUBLISHED_SAMPLE_PASSWORDS = new Set(['secret@123', 'mypass123', 'teacherpass1']);

export function isPublishedSamplePassword(password) {
  return PUBLISHED_SAMPLE_PASSWORDS.has(String(password ?? '').trim().toLowerCase());
}

export const PUBLISHED_SAMPLE_PASSWORD_ERROR =
  'password is the sample from the CSV template — set a real password for this account';
