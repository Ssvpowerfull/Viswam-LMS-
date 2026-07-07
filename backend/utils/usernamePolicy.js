import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { isValidUsername, normalizeLoginId } from './loginIdentity.js';

const RESERVED_USERNAMES = new Set([
  'admin',
  'teacher',
  'student',
  'support',
  'root',
  'system',
]);

const OFFENSIVE_WORDS = [
  'fuck',
  'shit',
  'bitch',
  'asshole',
  'bastard',
  'damn',
  'cunt',
  'dick',
  'pussy',
  'nigger',
  'faggot',
  'retard',
];

export function isReservedUsername(username) {
  const u = normalizeLoginId(username);
  return RESERVED_USERNAMES.has(u);
}

export function containsOffensiveWord(username) {
  const u = normalizeLoginId(username);
  return OFFENSIVE_WORDS.some((word) => u.includes(word));
}

export function validateUsernamePolicy(username, { excludeUserId } = {}) {
  const normalized = normalizeLoginId(username);
  if (!normalized) {
    return { valid: false, reason: 'Username is required' };
  }
  if (!isValidUsername(normalized)) {
    return {
      valid: false,
      reason: 'Username must be 3–40 characters (letters, numbers, . _ -)',
    };
  }
  if (isReservedUsername(normalized)) {
    return { valid: false, reason: 'This username is reserved' };
  }
  if (containsOffensiveWord(normalized)) {
    return { valid: false, reason: 'Username contains inappropriate language' };
  }
  return { valid: true, normalized };
}

export async function isUsernameAvailable(username, { excludeUserId } = {}) {
  const policy = validateUsernamePolicy(username, { excludeUserId });
  if (!policy.valid) {
    return { available: false, reason: policy.reason };
  }

  const normalized = policy.normalized;
  const userFilter = { username: normalized };
  if (excludeUserId) {
    userFilter._id = { $ne: excludeUserId };
  }

  const existingUser = await User.findOne(userFilter).select('_id').lean();
  if (existingUser) {
    return { available: false, reason: 'Username already exists' };
  }

  const existingTeacher = await Teacher.findOne({ username: normalized }).select('_id').lean();
  if (existingTeacher) {
    return { available: false, reason: 'Username already exists' };
  }

  return { available: true };
}
