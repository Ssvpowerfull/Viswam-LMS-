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

/** Production VPS — same API as mobile APK and Vercel backend proxy target. */
const PRODUCTION_API_URL = 'http://68.183.90.4:5000';

function isPrivateLanApi(url) {
  try {
    const { hostname } = new URL(url);
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
    if (hostname.startsWith('192.168.')) return true;
    if (hostname.startsWith('10.')) return true;
    const m = /^172\.(\d+)\./.exec(hostname);
    if (m) {
      const second = Number(m[1]);
      if (second >= 16 && second <= 31) return true;
    }
    return false;
  } catch {
    return false;
  }
}

const LOCAL_API_URL = 'http://localhost:5000';

function resolveApiProxyTarget() {
  const useLocal =
    process.env.VISWAM_USE_LOCAL_API === '1' ||
    process.env.VISWAM_USE_LOCAL_API === 'true' ||
    (isDev && !process.env.VISWAM_API_URL?.trim());
  const fromEnv = process.env.VISWAM_API_URL?.trim();
  const fromConfig = defaults.apiProxyTarget?.trim();
  let target = useLocal && !fromEnv
    ? LOCAL_API_URL
    : (fromEnv || fromConfig || PRODUCTION_API_URL).replace(/\/$/, '');

  // Client .exe builds must reach the public production API, not a dev LAN IP.
  if (app.isPackaged && !fromEnv && isPrivateLanApi(target)) {
    target = PRODUCTION_API_URL;
  }
  return target;
}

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
  const bundledEnv = process.env.VISWAM_USE_BUNDLED_WEB?.trim().toLowerCase();
  const useBundledWeb =
    app.isPackaged ||
    bundledEnv === '1' ||
    bundledEnv === 'true' ||
    (bundledEnv !== '0' && bundledEnv !== 'false' && defaults.useBundledWeb === true);
  const bundledWebPort = Number(
    process.env.VISWAM_BUNDLED_PORT || defaults.bundledWebPort || 4173,
  );
  const openDevToolsOnStart =
    isDev ||
    process.env.VISWAM_DEVTOOLS === '1' ||
    defaults.openDevToolsOnStart === true;

  const apiProxyTarget = resolveApiProxyTarget();

  return {
    appName: defaults.appName || 'VISWAM LMS',
    webAppUrl: webAppUrl.replace(/\/$/, ''),
    startPath: startPath.startsWith('/') ? startPath : `/${startPath}`,
    useBundledWeb,
    bundledWebPort,
    openDevToolsOnStart,
    apiProxyTarget,
    isLocalApi: isPrivateLanApi(apiProxyTarget),
    useLiveWebWithDirectApi: false,
  };
}

let mainWindow = null;
let staticServer = null;
let staticServerUrl = null;
let apiProxyServer = null;
let apiProxyBaseUrl = '';

function createProxyHandler(targetBase, rewritePath) {
  const http = require('http');
  const https = require('https');
  const { URL } = require('url');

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

function mountApiProxyRoutes(serverApp, apiProxyTarget) {
  const proxyTarget = (apiProxyTarget || PRODUCTION_API_URL).replace(/\/$/, '');
  const proxyToApi = createProxyHandler(proxyTarget, (url) => {
    const p = String(url || '');
    if (p.startsWith('/api/') || p === '/api') return p;
    if (p.startsWith('/uploads/') || p === '/uploads') return p;
    // Express strips the mount prefix on /uploads routes.
    if (p.startsWith('/products/')) return `/uploads${p}`;
    return p.startsWith('/') ? p : `/${p}`;
  });
  const proxyLegacyAbacusApi = createProxyHandler(proxyTarget, (url) => {
    const rest = String(url || '').replace(/^\/abacus-api/, '');
    return rest.startsWith('/api/') ? rest : `/api${rest}`;
  });

  serverApp.use('/api', proxyToApi);
  serverApp.use('/uploads', proxyToApi);
  serverApp.use('/abacus-api', proxyLegacyAbacusApi);
}

function listenOnLocalhost(serverApp, port) {
  return new Promise((resolve, reject) => {
    const server = serverApp.listen(port, '127.0.0.1', () => {
      resolve({ server, url: `http://127.0.0.1:${port}` });
    });
    server.on('error', reject);
  });
}

async function startApiProxyServer(port, apiProxyTarget) {
  const express = require('express');
  const serverApp = express();

  serverApp.use((req, res, next) => {
    const origin = req.headers.origin || '*';
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-Auth-Retry',
    );
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }
    next();
  });

  mountApiProxyRoutes(serverApp, apiProxyTarget);

  const { server, url } = await listenOnLocalhost(serverApp, port);
  apiProxyServer = server;
  apiProxyBaseUrl = url;
  return url;
}

function bundledDistDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'web-dist');
  }
  return path.join(__dirname, '..', 'web-dist');
}

async function startBundledStaticServer(port, apiProxyTarget) {
  const distDir = bundledDistDir();
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(
      `Bundled web not found at ${distDir}. Run: npm run build:client`,
    );
  }

  const express = require('express');
  const serverApp = express();
  mountApiProxyRoutes(serverApp, apiProxyTarget);
  serverApp.use(express.static(distDir, { index: 'index.html' }));
  serverApp.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });

  const { server, url } = await listenOnLocalhost(serverApp, port);
  staticServer = server;
  staticServerUrl = url;
  apiProxyBaseUrl = '';
  return url;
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
      sandbox: false,
      partition: 'persist:viswam',
      // Live Vercel UI uses same-origin /api (identical to browser).
      webSecurity: true,
      additionalArguments: [
        `viswam-api-direct=${encodeURIComponent(cfg.apiProxyTarget || '')}`,
        `viswam-api-base=${encodeURIComponent(cfg.apiBaseUrl || '')}`,
        `viswam-api-local=${cfg.isLocalApi ? '1' : '0'}`,
      ],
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

function resolveAboutDetails(cfg) {
  const installDir = app.isPackaged
    ? path.dirname(app.getPath('exe'))
    : path.join(__dirname, '..');
  const userDataDir = app.getPath('userData');
  const appUrl = cfg.useBundledWeb ? staticServerUrl : cfg.webAppUrl;
  const displayName = cfg.appName || 'SkillHour by Viswam Edutech';

  return (
    `${displayName}\n` +
    'One hour closer to success everyday.\n\n' +
    `Version: ${app.getVersion()}\n\n` +
    'WHERE FILES ARE SAVED\n' +
    `Program (installed app):\n${installDir}\n\n` +
    `App data (login session, offline OTT downloads):\n${userDataDir}\n\n` +
    `Web UI: ${appUrl}\n\n` +
    'Uninstall: Windows Settings → Apps → SkillHour, or Start Menu → SkillHour → Uninstall.'
  );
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
          label: 'Installation guide',
          click: () => {
            const guideCandidates = [
              path.join(process.resourcesPath, 'INSTALL.md'),
              path.join(__dirname, '..', 'INSTALL.md'),
            ];
            const guidePath = guideCandidates.find((p) => fs.existsSync(p));
            if (guidePath) {
              void shell.openPath(guidePath);
              return;
            }
            void dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'SkillHour — Install',
              message: 'How to install SkillHour',
              detail:
                '1. Run SkillHour-Setup.exe\n' +
                '2. Click Next → choose install folder → Install → Finish\n\n' +
                'Default install folder:\n' +
                '%LOCALAPPDATA%\\Programs\\SkillHour\n\n' +
                'App data folder:\n' +
                '%APPDATA%\\viswam-lms-desktop',
            });
          },
        },
        { type: 'separator' },
        {
          label: 'About SkillHour',
          click: () => {
            void dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'SkillHour',
              message: cfg.appName || 'SkillHour by Viswam Edutech',
              detail: resolveAboutDetails(cfg),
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

  ipcMain.handle('viswam:save-text-file', async (_event, defaultFilename, content) => {
    const win = BrowserWindow.getFocusedWindow();
    const name = String(defaultFilename || 'report.csv');
    const { canceled, filePath } = await dialog.showSaveDialog(win || undefined, {
      title: 'Save report',
      defaultPath: name,
      filters: [{ name: 'CSV', extensions: ['csv'] }, { name: 'Text', extensions: ['txt'] }],
    });
    if (canceled || !filePath) {
      return { ok: false, cancelled: true };
    }
    await fs.promises.writeFile(filePath, String(content ?? ''), 'utf8');
    return { ok: true, filePath };
  });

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

    session.defaultSession.setPermissionRequestHandler((_wc, _perm, callback) => {
      callback(true);
    });

    if (cfg.useBundledWeb) {
      try {
        await startBundledStaticServer(cfg.bundledWebPort, cfg.apiProxyTarget);
      } catch (err) {
        await dialog.showErrorBox(
          'VISWAM LMS — bundled web missing',
          err instanceof Error ? err.message : String(err),
        );
        app.quit();
        return;
      }
    } else {
      const apiPort = cfg.bundledWebPort + 1;
      try {
        await startApiProxyServer(apiPort, cfg.apiProxyTarget);
      } catch (err) {
        await dialog.showErrorBox(
          'VISWAM LMS — API proxy failed',
          err instanceof Error ? err.message : String(err),
        );
        app.quit();
        return;
      }
    }

    cfg.apiBaseUrl = apiProxyBaseUrl;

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
    if (apiProxyServer) {
      apiProxyServer.close();
      apiProxyServer = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
