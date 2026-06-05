const { contextBridge } = require('electron');

/** Same LMS API as mobile app (direct DigitalOcean — not Vercel /api proxy). */
const LMS_API = (
  process.env.VISWAM_API_URL || 'http://206.189.179.75:5000'
).replace(/\/$/, '');

contextBridge.exposeInMainWorld('viswamDesktop', {
  platform: 'windows',
  isDesktopApp: true,
  apiBaseUrl: LMS_API,
});
