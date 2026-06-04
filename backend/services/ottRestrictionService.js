import School from '../models/School.js';
import User from '../models/User.js';
import { DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB } from '../constants/ottDefaults.js';
import { getOttPlanPreset } from '../constants/ottPlans.js';

export async function resolveSchoolForAdminId(adminId) {
  if (!adminId) return null;
  const admin = await User.findById(adminId).select('schoolId role').lean();
  if (!admin?.schoolId) return null;
  return School.findById(admin.schoolId).lean();
}

export function mergeOttRestrictions(school) {
  const preset = getOttPlanPreset(school?.ottRestrictions?.plan);
  const stored = school?.ottRestrictions || {};
  return {
    plan: stored.plan || preset.plan,
    status: stored.status || preset.status,
    contentAccess: {
      ...preset.contentAccess,
      ...(stored.contentAccess || {}),
      hiddenVideos: [...(stored.contentAccess?.hiddenVideos || [])],
      hiddenClasses: [...(stored.contentAccess?.hiddenClasses || [])],
      hiddenSubjects: [...(stored.contentAccess?.hiddenSubjects || [])],
    },
    rules: Array.isArray(stored.rules) ? stored.rules : [],
    limits: {
      ...preset.limits,
      schoolMonthlyDownloadGB: DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB,
      defaultStudentMonthlyDownloadGB: 0,
      ...(stored.limits || {}),
    },
    features: { ...preset.features, ...(stored.features || {}) },
    streaming: { ...preset.streaming, ...(stored.streaming || {}) },
    delivery: {
      ...(stored.delivery || {}),
      webStreaming: false,
      mobileDownloads: stored.delivery?.mobileDownloads !== false,
    },
    studentDownloadQuotas: Array.isArray(stored.studentDownloadQuotas)
      ? stored.studentDownloadQuotas
      : [],
    usage: stored.usage || {
      monthlyBandwidthGBUsed: 0,
      downloadsThisMonth: 0,
      storageGBUsed: 0,
      schoolBytesDownloadedThisMonth: 0,
      lastUsageMonthKey: '',
    },
  };
}

export async function getOttRestrictionsForAdmin(adminId) {
  const school = await resolveSchoolForAdminId(adminId);
  if (!school) return mergeOttRestrictions(null);
  return mergeOttRestrictions(school);
}

export function assertSchoolOttAccess(restrictions, action = 'stream') {
  const r = restrictions || mergeOttRestrictions(null);
  if (r.status === 'suspended') {
    const err = new Error('School access is suspended. Contact your platform administrator.');
    err.code = 'SCHOOL_SUSPENDED';
    err.status = 403;
    throw err;
  }
  if (action === 'download' && !r.features?.downloads) {
    const err = new Error('Downloads are not enabled for your school plan.');
    err.code = 'DOWNLOADS_DISABLED';
    err.status = 403;
    throw err;
  }
  if (action === 'stream' && r.status === 'throttled') {
    return { ...r, throttled: true, effectiveMaxQuality: '480p' };
  }
  return { ...r, throttled: false, effectiveMaxQuality: r.streaming?.maxQuality || '720p' };
}

export async function assertAdminCanUseOtt(adminId, action = 'stream') {
  const restrictions = await getOttRestrictionsForAdmin(adminId);
  return assertSchoolOttAccess(restrictions, action);
}
