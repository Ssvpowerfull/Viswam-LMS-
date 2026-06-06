const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('viswamDesktop', {
  platform: 'windows',
  isDesktopApp: true,
  ottOffline: {
    list: (scope) => ipcRenderer.invoke('viswam-ott:list', scope),
    get: (scope, contentId) => ipcRenderer.invoke('viswam-ott:get', scope, contentId),
    download: (scope, contentId, remoteUrl, title, authToken) =>
      ipcRenderer.invoke('viswam-ott:download', scope, contentId, remoteUrl, title, authToken),
    getPlaybackUrl: (scope, contentId) =>
      ipcRenderer.invoke('viswam-ott:playback-url', scope, contentId),
    getStorageStats: (scope) => ipcRenderer.invoke('viswam-ott:storage-stats', scope),
    onProgress: (callback) => {
      const handler = (_event, data) => callback(data);
      ipcRenderer.on('viswam-ott:progress', handler);
      return () => ipcRenderer.removeListener('viswam-ott:progress', handler);
    },
  },
});
