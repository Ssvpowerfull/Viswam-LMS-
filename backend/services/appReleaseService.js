import AppReleaseConfig from '../models/AppReleaseConfig.js';

const PLATFORMS = ['android', 'ios', 'desktop'];

const DEFAULT_PLATFORM = {
  latestVersion: '1.0.0',
  minimumVersion: '1.0.0',
  forceUpdate: false,
  updateUrl: '',
  message: 'A new version is available. Please update to continue using the app.',
};

function parseParts(version) {
  return String(version || '0')
    .trim()
    .split('.')
    .map((n) => {
      const v = parseInt(n, 10);
      return Number.isFinite(v) ? v : 0;
    });
}

/** @returns {-1 | 0 | 1} */
export function compareSemver(a, b) {
  const pa = parseParts(a);
  const pb = parseParts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da < db) return -1;
    if (da > db) return 1;
  }
  return 0;
}

function normalizePlatform(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    latestVersion: String(src.latestVersion || DEFAULT_PLATFORM.latestVersion).trim(),
    minimumVersion: String(src.minimumVersion || DEFAULT_PLATFORM.minimumVersion).trim(),
    forceUpdate: Boolean(src.forceUpdate),
    updateUrl: String(src.updateUrl || '').trim(),
    message: String(src.message || DEFAULT_PLATFORM.message).trim(),
  };
}

function sanitizeConfig(doc) {
  const plain = doc?.toObject ? doc.toObject() : doc || {};
  return {
    android: normalizePlatform(plain.android),
    ios: normalizePlatform(plain.ios),
    desktop: normalizePlatform(plain.desktop),
    updatedAt: plain.updatedAt || null,
  };
}

export async function getAppReleaseConfig() {
  let doc = await AppReleaseConfig.findOne({ singletonKey: 'default' });
  if (!doc) {
    doc = await AppReleaseConfig.create({ singletonKey: 'default' });
  }
  return sanitizeConfig(doc);
}

export function evaluateReleaseCheck(platform, currentVersion, config) {
  const key = PLATFORMS.includes(platform) ? platform : 'android';
  const policy = normalizePlatform(config?.[key]);
  const current = String(currentVersion || '0').trim() || '0';

  const belowMinimum = compareSemver(current, policy.minimumVersion) < 0;
  const belowLatest = compareSemver(current, policy.latestVersion) < 0;
  const updateRequired =
    belowMinimum || (policy.forceUpdate && belowLatest);
  const updateRecommended = belowLatest && !updateRequired;

  return {
    platform: key,
    currentVersion: current,
    latestVersion: policy.latestVersion,
    minimumVersion: policy.minimumVersion,
    forceUpdate: policy.forceUpdate,
    updateRequired,
    updateRecommended,
    message: policy.message,
    updateUrl: policy.updateUrl,
  };
}

export async function checkAppRelease(platform, currentVersion) {
  const config = await getAppReleaseConfig();
  return evaluateReleaseCheck(platform, currentVersion, config);
}

export async function updateAppReleaseConfig(payload, userId) {
  const updates = {};
  for (const key of PLATFORMS) {
    if (payload?.[key] && typeof payload[key] === 'object') {
      updates[key] = normalizePlatform(payload[key]);
    }
  }

  const doc = await AppReleaseConfig.findOneAndUpdate(
    { singletonKey: 'default' },
    {
      $set: {
        ...updates,
        ...(userId ? { updatedBy: userId } : {}),
      },
    },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  return sanitizeConfig(doc);
}
