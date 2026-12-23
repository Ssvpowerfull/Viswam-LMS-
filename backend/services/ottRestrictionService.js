import { DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB } from '../constants/ottDefaults.js';
import { assertCastingAllowed, isScreenProtectionEnabled, resolveAllowCasting } from './ottCastPolicy.js';
import { getOttPlanPreset } from '../constants/ottPlans.js';
import {
  DEFAULT_OTT_DELIVERY_MODE,
  DEFAULT_MAX_VIDEO_VIEWS,
  normalizeOttDeliveryMode,
  normalizeMaxVideoViews,
  ottModeAllowsDownload,
  ottModeAllowsStream,
} from '../constants/ottDelivery.js';

export async function resolveSchoolForAdminId(adminId) {
  if (!adminId) return null;
  const { findSchoolForAdminId } = await import('../utils/accountSchool.js');
  return findSchoolForAdminId(adminId);
}

export function mergeOttRestrictions(school) {
  const preset = getOttPlanPreset(school?.ottRestrictions?.plan);
  const stored = school?.ottRestrictions || {};
  const mode = normalizeOttDeliveryMode(stored.mode);
  const legacyDownloads = stored.features?.downloads !== false;
  const downloadsEnabled =
    stored.downloadsEnabled !== undefined
      ? stored.downloadsEnabled !== false
      : legacyDownloads && ottModeAllowsDownload(mode);
  const streamingEnabled =
    stored.streamingEnabled !== undefined
      ? stored.streamingEnabled !== false
      : ottModeAllowsStream(mode);

  return {
    plan: stored.plan || preset.plan,
    status: stored.status || preset.status,
    suspended: stored.status === 'suspended' || stored.suspended === true,
    mode,
    monthlyQuotaGB:
      Number(stored.monthlyQuotaGB ?? stored.limits?.schoolMonthlyDownloadGB) ||
      DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB,
    streamingEnabled,
    downloadsEnabled,
    maxVideoViews: normalizeMaxVideoViews(
      stored.maxVideoViews !== undefined ? stored.maxVideoViews : DEFAULT_MAX_VIDEO_VIEWS,
    ),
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
      schoolMonthlyDownloadGB:
        Number(stored.monthlyQuotaGB ?? stored.limits?.schoolMonthlyDownloadGB) ||
        DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB,
      defaultStudentMonthlyDownloadGB: 0,
      ...(stored.limits || {}),
    },
    features: {
      ...preset.features,
      ...(stored.features || {}),
      downloads: downloadsEnabled,
      /** Block screenshots and screen recording (default on). Independent of casting. */
      screenProtection: isScreenProtectionEnabled(stored.features),
      allowCasting: resolveAllowCasting(stored.features),
    },
    screenProtectionEnabled: isScreenProtectionEnabled(stored.features),
    allowCastingEnabled: resolveAllowCasting(stored.features),
    streaming: { ...preset.streaming, ...(stored.streaming || {}) },
    delivery: {
      ...(stored.delivery || {}),
      webStreaming: streamingEnabled,
      mobileDownloads: downloadsEnabled,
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
  if (r.status === 'suspended' || r.suspended) {
    const err = new Error('School access is suspended. Contact your platform administrator.');
    err.code = 'SCHOOL_SUSPENDED';
    err.status = 403;
    throw err;
  }
  if (action === 'download') {
    if (!ottModeAllowsDownload(r.mode)) {
      const err = new Error('Downloads are not enabled for your school (streaming-only mode).');
      err.code = 'DOWNLOADS_DISABLED';
      err.status = 403;
      throw err;
    }
    if (!r.downloadsEnabled && !r.features?.downloads) {
      const err = new Error('Downloads are not enabled for your school plan.');
      err.code = 'DOWNLOADS_DISABLED';
      err.status = 403;
      throw err;
    }
  }
  if (action === 'stream') {
    if (!ottModeAllowsStream(r.mode)) {
      const err = new Error('Streaming is not enabled for your school (download-only mode).');
      err.code = 'STREAMING_DISABLED';
      err.status = 403;
      throw err;
    }
    if (!r.streamingEnabled) {
      const err = new Error('Streaming is not enabled for your school plan.');
      err.code = 'STREAMING_DISABLED';
      err.status = 403;
      throw err;
    }
    if (r.status === 'throttled') {
      return { ...r, throttled: true, effectiveMaxQuality: '480p' };
    }
  }
  if (action === 'cast') {
    assertSchoolOttAccess(r, 'stream');
    assertCastingAllowed(r);
  }
  return {
    ...r,
    throttled: false,
    effectiveMaxQuality: r.streaming?.maxQuality || '720p',
  };
}

export async function assertAdminCanUseOtt(adminId, action = 'stream') {
  const restrictions = await getOttRestrictionsForAdmin(adminId);
  return assertSchoolOttAccess(restrictions, action);
}
