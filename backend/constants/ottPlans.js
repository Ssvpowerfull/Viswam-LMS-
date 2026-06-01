/** Default OTT restriction presets per subscription plan (super admin can override per school). */
export const OTT_PLAN_PRESETS = {
  basic: {
    plan: 'basic',
    status: 'active',
    contentAccess: { mode: 'restricted', classes: [], subjects: [], videos: [], categories: [] },
    limits: {
      maxStudents: 500,
      maxTeachers: 30,
      maxVideos: 100,
      maxStorageGB: 50,
      monthlyBandwidthGB: 100,
      maxDownloadsPerMonth: 0,
      maxDevicesPerUser: 1,
    },
    features: {
      downloads: false,
      reports: false,
      analytics: false,
      hdStreaming: false,
      playlistCreation: false,
    },
    streaming: { maxQuality: '480p', maxConcurrentStreams: 1 },
  },
  standard: {
    plan: 'standard',
    status: 'active',
    contentAccess: { mode: 'restricted', classes: [], subjects: [], videos: [], categories: [] },
    limits: {
      maxStudents: 1000,
      maxTeachers: 50,
      maxVideos: 300,
      maxStorageGB: 100,
      monthlyBandwidthGB: 500,
      maxDownloadsPerMonth: 500,
      maxDevicesPerUser: 2,
    },
    features: {
      downloads: true,
      reports: true,
      analytics: false,
      hdStreaming: true,
      playlistCreation: true,
    },
    streaming: { maxQuality: '720p', maxConcurrentStreams: 2 },
  },
  premium: {
    plan: 'premium',
    status: 'active',
    contentAccess: { mode: 'restricted', classes: [], subjects: [], videos: [], categories: [] },
    limits: {
      maxStudents: 3000,
      maxTeachers: 120,
      maxVideos: 500,
      maxStorageGB: 250,
      monthlyBandwidthGB: 5000,
      maxDownloadsPerMonth: 2000,
      maxDevicesPerUser: 3,
    },
    features: {
      downloads: true,
      reports: true,
      analytics: true,
      hdStreaming: true,
      playlistCreation: true,
    },
    streaming: { maxQuality: '1080p', maxConcurrentStreams: 3 },
  },
  enterprise: {
    plan: 'enterprise',
    status: 'active',
    contentAccess: { mode: 'all', classes: [], subjects: [], videos: [], categories: [] },
    limits: {
      maxStudents: 10000,
      maxTeachers: 500,
      maxVideos: 5000,
      maxStorageGB: 1000,
      monthlyBandwidthGB: 20000,
      maxDownloadsPerMonth: 10000,
      maxDevicesPerUser: 5,
    },
    features: {
      downloads: true,
      reports: true,
      analytics: true,
      hdStreaming: true,
      playlistCreation: true,
    },
    streaming: { maxQuality: '1080p', maxConcurrentStreams: 5 },
  },
};

export function getOttPlanPreset(plan) {
  const key = String(plan || 'standard').toLowerCase();
  return OTT_PLAN_PRESETS[key] || OTT_PLAN_PRESETS.standard;
}
