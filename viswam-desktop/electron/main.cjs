const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, Menu, shell, dialog, session, ipcMain, protocol } = require('electron');
const ottOffline = require('./ott-offline.cjs');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'viswam-ott',
    privileges: {
      secure: true,
      standard: true,
      supportFetchAPI: true,
      stream: true,
      corsEnabled: true,
    },
  },
]);

const isDev = process.argv.includes('--dev');
const configPath = path.join(__dirname, '..', 'config.default.json');
const defaults = JSON.parse(fs.readFileSync(configPath, 'utf8'));

function loadConfig() {
  const webAppUrl =
    process.env.VISWAM_WEB_APP_URL?.trim() ||
    defaults.webAppUrl ||
    'https://viswam-lms-frontend.vercel.app';
  let startPath = process.env.VISWAM_START_PATH?.trim() || defaults.startPath || '/';
  // Legacy desktop builds used /login; the SPA login route is / (also /auth/login, /signin).
  if (startPath === '/login') {
    startPath = '/';
  }
  const useBundledWeb =
    app.isPackaged ||
    process.env.VISWAM_USE_BUNDLED_WEB === '1' ||
    process.env.VISWAM_USE_BUNDLED_WEB === 'true' ||
    defaults.useBundledWeb === true;
  const bundledWebPort = Number(
    process.env.VISWAM_BUNDLED_PORT || defaults.bundledWebPort || 4173,
  );
  const openDevToolsOnStart =
    isDev ||
    process.env.VISWAM_DEVTOOLS === '1' ||
    defaults.openDevToolsOnStart === true;

  return {
    appName: defaults.appName || 'VISWAM LMS',
    webAppUrl: webAppUrl.replace(/\/$/, ''),
    startPath: startPath.startsWith('/') ? startPath : `/${startPath}`,
    useBundledWeb,
    bundledWebPort,
    openDevToolsOnStart,
    apiProxyTarget:
      process.env.VISWAM_API_URL?.trim() ||
      defaults.apiProxyTarget ||
      'http://68.183.90.4:5000',
    abacusProxyTarget:
      process.env.VISWAM_ABACUS_API_URL?.trim() ||
      defaults.abacusProxyTarget ||
      'https://viswam-abacus-backend-production.up.railway.app',
    useLiveWebWithDirectApi: false,
  };
}

let mainWindow = null;
let staticServer = null;
let staticServerUrl = null;

function bundledDistDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'web-dist');
  }
  return path.join(__dirname, '..', 'web-dist');
}

async function startBundledStaticServer(port, apiProxyTarget, abacusProxyTarget) {
  const distDir = bundledDistDir();
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(
      `Bundled web not found at ${distDir}. Run: npm run build:client`,
    );
  }

  const http = require('http');
  const https = require('https');
  const { URL } = require('url');

  const proxyTarget = (apiProxyTarget || 'https://viswam-lms-frontend.vercel.app').replace(
    /\/$/,
    '',
  );

  function createProxyHandler(targetBase, rewritePath) {
    return (req, res) => {
      let target;
      try {
        target = new URL(targetBase);
      } catch {
        res.statusCode = 502;
        res.end('Invalid API URL');
        return;
      }

      const lib = target.protocol === 'https:' ? https : http;
      const chunks = [];

      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        const body = Buffer.concat(chunks);
        const headers = { ...req.headers, host: target.host, 'content-length': body.length };
        delete headers.origin;
        delete headers.referer;

        const proxyReq = lib.request(
          {
            hostname: target.hostname,
            port: target.port || (target.protocol === 'https:' ? 443 : 80),
            path: rewritePath(req.originalUrl || req.url),
            method: req.method,
            headers,
            timeout: 60 * 60 * 1000,
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
            proxyRes.pipe(res);
          },
        );

        proxyReq.on('error', () => {
          if (!res.headersSent) {
            res.statusCode = 502;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                message: 'Cannot reach API server. Check network and firewall settings.',
              }),
            );
          }
        });

        if (body.length) proxyReq.write(body);
        proxyReq.end();
      });
    };
  }

  const proxyToApi = createProxyHandler(proxyTarget, (url) => url);
  const proxyToAbacusApi = createProxyHandler(
    (abacusProxyTarget || 'https://viswam-abacus-backend-production.up.railway.app').replace(
      /\/$/,
      '',
    ),
    (url) => {
      const rest = String(url || '').replace(/^\/abacus-api/, '');
      return rest.startsWith('/api/') ? rest : `/api${rest}`;
    },
  );

  const express = require('express');
  const serverApp = express();
  serverApp.use('/api', proxyToApi);
  serverApp.use('/uploads', proxyToApi);
  serverApp.use('/abacus-api', proxyToAbacusApi);
  serverApp.use(express.static(distDir, { index: 'index.html' }));
  serverApp.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });

  return new Promise((resolve, reject) => {
    const server = serverApp.listen(port, '127.0.0.1', () => {
      staticServer = server;
      staticServerUrl = `http://127.0.0.1:${port}`;
      resolve(staticServerUrl);
    });
    server.on('error', reject);
  });
}

function resolveStartUrl(cfg) {
  if (cfg.useBundledWeb) {
    if (!staticServerUrl) {
      throw new Error('Bundled static server is not running');
    }
    return `${staticServerUrl}${cfg.startPath}`;
  }
  return `${cfg.webAppUrl}${cfg.startPath}`;
}

function resolveWindowIcon() {
  const candidates = [
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(process.resourcesPath, 'build', 'icon.png'),
  ];
  for (const iconPath of candidates) {
    if (fs.existsSync(iconPath)) return iconPath;
  }
  return undefined;
}

function createWindow(cfg) {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    show: false,
    title: cfg.appName,
    icon: resolveWindowIcon(),
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Live Vercel UI uses same-origin /api (identical to browser).
      webSecurity: true,
      additionalArguments: [`viswam-api-direct=${encodeURIComponent(cfg.apiProxyTarget || '')}`],
    },
  });

  mainWindow.webContents.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  );

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    if (cfg.openDevToolsOnStart) {
      mainWindow.webContents.openDevTools({ mode: 'detach' });
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    try {
      const target = new URL(url);
      const start = new URL(resolveStartUrl(cfg));
      const sameApp =
        target.origin === start.origin ||
        (cfg.useBundledWeb && target.hostname === '127.0.0.1');
      if (!sameApp) {
        event.preventDefault();
        void shell.openExternal(url);
      }
    } catch {
      /* allow */
    }
  });

  const startUrl = resolveStartUrl(cfg);
  void mainWindow.loadURL(startUrl);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function buildMenu(cfg) {
  const template = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow?.webContents.reload(),
        },
        {
          label: 'Home',
          click: () => mainWindow?.loadURL(resolveStartUrl(cfg)),
        },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Open web app in browser',
          click: () => void shell.openExternal(cfg.webAppUrl),
        },
        {
          label: 'About VISWAM LMS Desktop',
          click: () => {
            void dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'VISWAM LMS',
              message: 'VISWAM LMS Desktop',
              detail:
                'This app loads the same web application as the browser and mobile WebView.\n\n' +
                `URL: ${cfg.useBundledWeb ? staticServerUrl : cfg.webAppUrl}\n\n` +
                'OTT videos: save and play inside this desktop app or the mobile app only.',
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerOttOfflineIpc() {
  const userData = () => app.getPath('userData');

  ipcMain.handle('viswam-ott:list', (_event, scope) =>
    ottOffline.listOffline(userData(), scope || 'teacher'),
  );

  ipcMain.handle('viswam-ott:get', (_event, scope, contentId) =>
    ottOffline.getOffline(userData(), scope || 'teacher', contentId),
  );

  ipcMain.handle('viswam-ott:storage-stats', (_event, scope) =>
    ottOffline.getStorageStats(userData(), scope || 'teacher'),
  );

  ipcMain.handle('viswam-ott:playback-url', (_event, scope, contentId) => {
    const row = ottOffline.getOffline(userData(), scope || 'teacher', contentId);
    if (!row) return null;
    const scopeSeg = encodeURIComponent(String(scope || 'teacher'));
    const id = encodeURIComponent(String(contentId));
    return `viswam-ott://offline/${scopeSeg}/${id}`;
  });

  ipcMain.handle('viswam-ott:delete', (_event, scope, contentId) => {
    ottOffline.deleteOffline(userData(), scope || 'teacher', contentId);
    return true;
  });

  ipcMain.handle('viswam-ott:cancel', (_event, scope, contentId) => {
    ottOffline.cancelDownload(userData(), scope || 'teacher', contentId);
    return true;
  });

  ipcMain.handle(
    'viswam-ott:download',
    async (event, scope, contentId, remoteUrl, title, authToken, meta) => {
      const win = BrowserWindow.fromWebContents(event.sender);
      return ottOffline.downloadToDevice(
        userData(),
        scope || 'teacher',
        contentId,
        remoteUrl,
        title,
        authToken,
        (progress) => {
          win?.webContents.send('viswam-ott:progress', {
            contentId: String(contentId),
            ...progress,
          });
        },
        meta && typeof meta === 'object' ? meta : {},
      );
    },
  );
}

function registerOttPlaybackProtocol() {
  protocol.registerFileProtocol('viswam-ott', (request, callback) => {
    try {
      const url = new URL(request.url);
      let scope = 'teacher';
      let contentId = '';
      const pathParts = url.pathname.split('/').filter(Boolean);
      if (url.hostname === 'offline') {
        scope = decodeURIComponent(pathParts[0] || 'teacher');
        contentId = decodeURIComponent(pathParts[1] || '');
      } else if (pathParts[0] === 'offline') {
        scope = decodeURIComponent(pathParts[1] || 'teacher');
        contentId = decodeURIComponent(pathParts[2] || '');
      } else {
        scope = decodeURIComponent(pathParts[0] || 'teacher');
        contentId = decodeURIComponent(pathParts[1] || '');
      }
      const row = ottOffline.getOffline(app.getPath('userData'), scope, contentId);
      if (!row?.localPath) {
        callback({ error: -2 });
        return;
      }
      callback({ path: row.localPath });
    } catch {
      callback({ error: -2 });
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const cfg = loadConfig();

    registerOttPlaybackProtocol();
    registerOttOfflineIpc();

    await session.defaultSession.clearCache();
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, callback) => {
      callback(true);
    });

    if (cfg.useBundledWeb) {
      try {
        await startBundledStaticServer(
          cfg.bundledWebPort,
          cfg.apiProxyTarget,
          cfg.abacusProxyTarget,
        );
      } catch (err) {
        await dialog.showErrorBox(
          'VISWAM LMS — bundled web missing',
          err instanceof Error ? err.message : String(err),
        );
        app.quit();
        return;
      }
    }

    buildMenu(cfg);
    createWindow(cfg);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow(cfg);
      }
    });
  });

  app.on('window-all-closed', () => {
    if (staticServer) {
      staticServer.close();
      staticServer = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
