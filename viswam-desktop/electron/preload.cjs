const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('viswamDesktop', {
  platform: 'windows',
  isDesktopApp: true,
});
