const { contextBridge, ipcRenderer } = require('electron');
const path = require('path');

let appVersion = '1.0.0';
try {
  appVersion = require(path.join(__dirname, '..', 'package.json')).version;
} catch {
  // ignore
}

function readApiDirectUrl() {
  const arg = process.argv.find((a) => a.startsWith('viswam-api-direct='));
  return arg ? decodeURIComponent(arg.slice('viswam-api-direct='.length)) : '';
}

function readIsLocalApi() {
  const arg = process.argv.find((a) => a.startsWith('viswam-api-local='));
  return arg ? arg.slice('viswam-api-local='.length) === '1' : false;
}

function readApiBaseUrl() {
  const arg = process.argv.find((a) => a.startsWith('viswam-api-base='));
  return arg ? decodeURIComponent(arg.slice('viswam-api-base='.length)) : '';
}

contextBridge.exposeInMainWorld('viswamDesktop', {
  platform: 'windows',
  isDesktopApp: true,
  appVersion,
  /** Bundled mode: same-origin /api. Live Vercel mode: local proxy to VPS. */
  apiBaseUrl: readApiBaseUrl(),
  apiDirectUrl: readApiDirectUrl(),
  isLocalApi: readIsLocalApi(),
  setContentProtection: (enabled) =>
    ipcRenderer.invoke('viswam:set-content-protection', Boolean(enabled)),
  saveTextFile: (defaultFilename, content) =>
    ipcRenderer.invoke('viswam:save-text-file', defaultFilename, content),
  saveBinaryFromUrl: (downloadUrl, defaultFilename) =>
    ipcRenderer.invoke('viswam:save-binary-from-url', downloadUrl, defaultFilename),
  saveBinaryFile: (defaultFilename, base64Content, mimeType) =>
    ipcRenderer.invoke('viswam:save-binary-file', defaultFilename, base64Content, mimeType),
  fetchBinaryFromUrl: (downloadUrl) =>
    ipcRenderer.invoke('viswam:fetch-binary-from-url', downloadUrl),
  /** S-03: Google Cast to a TV on the same Wi‑Fi. Devices are referenced by id only. */
  cast: {
    cancel: () => ipcRenderer.invoke('viswam-cast:cancel'),
    onFound: (cb) => {
      const handler = (_, device) => cb(device);
      ipcRenderer.on('viswam-cast:found', handler);
      return () => ipcRenderer.removeListener('viswam-cast:found', handler);
    },
    discover: () => ipcRenderer.invoke('viswam-cast:discover'),
    start: (deviceId, media) => ipcRenderer.invoke('viswam-cast:start', deviceId, media),
    control: (action, value) => ipcRenderer.invoke('viswam-cast:control', action, value),
    onStatus: (callback) => {
      const handler = (_event, data) => callback(data);
      ipcRenderer.on('viswam-cast:status', handler);
      return () => ipcRenderer.removeListener('viswam-cast:status', handler);
    },
  },
  ottOffline: {
    list: (scope) => ipcRenderer.invoke('viswam-ott:list', scope),
    get: (scope, contentId) => ipcRenderer.invoke('viswam-ott:get', scope, contentId),
    download: (scope, contentId, remoteUrl, title, authToken, meta) =>
      ipcRenderer.invoke(
        'viswam-ott:download',
        scope,
        contentId,
        remoteUrl,
        title,
        authToken,
        meta && typeof meta === 'object' ? meta : {},
      ),
    cancel: (scope, contentId) => ipcRenderer.invoke('viswam-ott:cancel', scope, contentId),
    getPlaybackUrl: (scope, contentId) =>
      ipcRenderer.invoke('viswam-ott:playback-url', scope, contentId),
    startCast: (scope, contentId) =>
      ipcRenderer.invoke('viswam-ott:cast-url', scope, contentId),
    stopCast: () => ipcRenderer.invoke('viswam-ott:cast-stop'),
    getStorageStats: (scope) => ipcRenderer.invoke('viswam-ott:storage-stats', scope),
    delete: (scope, contentId) => ipcRenderer.invoke('viswam-ott:delete', scope, contentId),
    onProgress: (callback) => {
      const handler = (_event, data) => callback(data);
      ipcRenderer.on('viswam-ott:progress', handler);
      return () => ipcRenderer.removeListener('viswam-ott:progress', handler);
    },
  },
});
