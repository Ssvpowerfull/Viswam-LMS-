import AppReleaseConfig from '../models/AppReleaseConfig.js';

const PLATFORMS = ['android', 'ios', 'desktop'];

const ANDROID_PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.akhilesh26.viswamlms';

const DEFAULT_PLATFORM = {
  latestVersion: '1.0.0',
  minimumVersion: '1.0.0',
  forceUpdate: false,
  updateUrl: '',
  message: 'A new version is available. Please update to continue using the app.',
};

const DEFAULT_PLATFORM_BY_KEY = {
  android: {
    ...DEFAULT_PLATFORM,
    latestVersion: '1.1.3',
    forceUpdate: true,
    updateUrl: ANDROID_PLAY_STORE_URL,
    message:
      'A new version of SkillHour is available on the Play Store. Please update to continue using the app.',
  },
  ios: { ...DEFAULT_PLATFORM },
  desktop: { ...DEFAULT_PLATFORM },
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

function normalizePlatform(raw, platformKey = 'android') {
  const defaults =
    DEFAULT_PLATFORM_BY_KEY[platformKey] || DEFAULT_PLATFORM_BY_KEY.android;
  const src = raw && typeof raw === 'object' ? raw : {};
  let updateUrl = String(src.updateUrl || defaults.updateUrl || '').trim();
  if (!updateUrl && platformKey === 'android') {
    updateUrl = ANDROID_PLAY_STORE_URL;
  }
  return {
    latestVersion: String(src.latestVersion || defaults.latestVersion).trim(),
    minimumVersion: String(src.minimumVersion || defaults.minimumVersion).trim(),
    forceUpdate: Boolean(src.forceUpdate),
    updateUrl,
    message: String(src.message || defaults.message).trim(),
  };
}

function sanitizeConfig(doc) {
  const plain = doc?.toObject ? doc.toObject() : doc || {};
  return {
    android: normalizePlatform(plain.android, 'android'),
    ios: normalizePlatform(plain.ios, 'ios'),
    desktop: normalizePlatform(plain.desktop, 'desktop'),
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
  const policy = normalizePlatform(config?.[key], key);
  const current = String(currentVersion || '0').trim() || '0';

  const belowMinimum = compareSemver(current, policy.minimumVersion) < 0;
  const belowLatest = compareSemver(current, policy.latestVersion) < 0;
  const isMobileStore = key === 'android' || key === 'ios';
  // Mobile: block whenever the installed build is older than Latest version (Play Store / App Store).
  // Desktop: only hard-block when Force update is enabled or below minimum.
  const updateRequired =
    belowMinimum ||
    (isMobileStore ? belowLatest : policy.forceUpdate && belowLatest);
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
      updates[key] = normalizePlatform(payload[key], key);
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
