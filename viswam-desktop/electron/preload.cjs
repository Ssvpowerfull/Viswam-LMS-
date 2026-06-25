const { contextBridge, ipcRenderer } = require('electron');

function readApiDirectUrl() {
  const arg = process.argv.find((a) => a.startsWith('viswam-api-direct='));
  return arg ? decodeURIComponent(arg.slice('viswam-api-direct='.length)) : '';
}

contextBridge.exposeInMainWorld('viswamDesktop', {
  platform: 'windows',
  isDesktopApp: true,
  /** Same-origin /api — proxied by electron/main.cjs to VISWAM_API_URL (LMS + Abacus) */
  apiBaseUrl: '',
  apiDirectUrl: readApiDirectUrl(),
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
    getStorageStats: (scope) => ipcRenderer.invoke('viswam-ott:storage-stats', scope),
    delete: (scope, contentId) => ipcRenderer.invoke('viswam-ott:delete', scope, contentId),
    onProgress: (callback) => {
      const handler = (_event, data) => callback(data);
      ipcRenderer.on('viswam-ott:progress', handler);
      return () => ipcRenderer.removeListener('viswam-ott:progress', handler);
    },
  },
});
