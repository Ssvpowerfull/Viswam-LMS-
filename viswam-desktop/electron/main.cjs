const path = require('path');
const fs = require('fs');
const http = require('http');
const { app, BrowserWindow, Menu, shell, dialog, session, ipcMain } = require('electron');
const ottOffline = require('./ott-offline.cjs');
const { registerCastIpc, createRememberingDiscovery, discoverCastDevices, combineTvDiscovery } = require('./cast-sender.cjs');
const { createOfflineCastServer } = require('./ott-offline-cast.cjs');
const { discoverDlnaRenderers } = require('./dlna-sender.cjs');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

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

let castIpc = null;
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

  // YouTube Error 153 in Electron: embeds require a public https Referer.
  // Bundled UI is served from http://127.0.0.1 — never send that as Referer.
  const youtubeReferer = (() => {
    const configured = String(cfg.webAppUrl || '').trim().replace(/\/$/, '');
    if (configured.startsWith('https://')) return `${configured}/`;
    return 'https://www.youtube.com/';
  })();
  const viswamSession = mainWindow.webContents.session;
  viswamSession.setPermissionRequestHandler((_wc, _perm, callback) => {
    callback(true);
  });
  viswamSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        '*://*.youtube.com/*',
        '*://*.youtube-nocookie.com/*',
        '*://*.youtu.be/*',
        '*://*.googlevideo.com/*',
      ],
    },
    (details, callback) => {
      const requestHeaders = { ...details.requestHeaders };
      requestHeaders.Referer = youtubeReferer;
      requestHeaders.referer = youtubeReferer;
      callback({ requestHeaders });
    },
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
    void castIpc?.stopAll();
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

  ipcMain.handle('viswam:set-content-protection', async (event, enabled) => {
    const win = BrowserWindow.fromWebContents(event.sender) || mainWindow;
    if (!win || win.isDestroyed()) return { ok: false };
    try {
      // Windows: WDA_EXCLUDEFROMCAPTURE — window appears black in screenshots/recordings.
      win.setContentProtection(Boolean(enabled));
      return { ok: true, enabled: Boolean(enabled) };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Could not set content protection',
      };
    }
  });

  ipcMain.handle('viswam:save-text-file', async (_event, defaultFilename, content) => {
    const win = BrowserWindow.getFocusedWindow();
    const name = String(defaultFilename || 'report.csv');
    const { canceled, filePath } = await dialog.showSaveDialog(win || undefined, {
      title: 'Save file',
      defaultPath: name,
      filters: [
        { name: 'CSV / Excel', extensions: ['csv', 'xlsx', 'xls'] },
        { name: 'Text', extensions: ['txt'] },
      ],
    });
    if (canceled || !filePath) {
      return { ok: false, cancelled: true };
    }
    await fs.promises.writeFile(filePath, String(content ?? ''), 'utf8');
    void shell.openPath(filePath);
    return { ok: true, filePath };
  });

  ipcMain.handle('viswam:save-binary-file', async (_event, defaultFilename, base64Content, mimeType) => {
    const win = BrowserWindow.getFocusedWindow();
    const name = String(defaultFilename || 'report.xlsx');
    const ext = path.extname(name).replace(/^\./, '') || 'xlsx';
    try {
      const buffer = Buffer.from(String(base64Content || ''), 'base64');
      const { canceled, filePath } = await dialog.showSaveDialog(win || undefined, {
        title: 'Save file',
        defaultPath: name,
        filters: [
          { name: 'Excel', extensions: ['xlsx', 'xls'] },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      if (canceled || !filePath) {
        return { ok: false, cancelled: true };
      }
      const outPath = path.extname(filePath) ? filePath : `${filePath}.${ext}`;
      await fs.promises.writeFile(outPath, buffer);
      void shell.openPath(outPath);
      return { ok: true, filePath: outPath };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Could not save file',
      };
    }
  });

  ipcMain.handle('viswam:fetch-binary-from-url', async (_event, downloadUrl) => {
    try {
      const raw = String(downloadUrl || '').trim();
      if (!raw) return { ok: false, message: 'Missing URL' };

      let fetchUrl = raw;
      if (raw.startsWith('/')) {
        const base = apiProxyBaseUrl || staticServerUrl || 'http://127.0.0.1';
        fetchUrl = `${base.replace(/\/$/, '')}${raw}`;
      }

      const headers = {};
      try {
        const parsed = new URL(fetchUrl);
        const token = parsed.searchParams.get('token');
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        /* ignore */
      }

      const res = await fetch(fetchUrl, { headers });
      if (!res.ok) {
        return { ok: false, status: res.status, message: `Download failed (${res.status})` };
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      return { ok: true, base64: buffer.toString('base64'), byteLength: buffer.length };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Could not fetch file',
      };
    }
  });

  ipcMain.handle('viswam:save-binary-from-url', async (_event, downloadUrl, defaultFilename) => {
    const win = BrowserWindow.getFocusedWindow();
    const name = String(defaultFilename || 'document.xlsx');
    const ext = path.extname(name).replace(/^\./, '') || 'xlsx';
    try {
      const raw = String(downloadUrl || '').trim();
      if (!raw) return { ok: false, message: 'Missing URL' };

      let fetchUrl = raw;
      if (raw.startsWith('/')) {
        const base = apiProxyBaseUrl || staticServerUrl || 'http://127.0.0.1';
        fetchUrl = `${base.replace(/\/$/, '')}${raw}`;
      }

      const headers = {};
      try {
        const parsed = new URL(fetchUrl);
        const token = parsed.searchParams.get('token');
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch {
        /* ignore */
      }

      const res = await fetch(fetchUrl, { headers });
      if (!res.ok) {
        return { ok: false, message: `Download failed (${res.status})` };
      }
      const buffer = Buffer.from(await res.arrayBuffer());
      const { canceled, filePath } = await dialog.showSaveDialog(win || undefined, {
        title: 'Save file',
        defaultPath: name,
        filters: [
          { name: 'Documents', extensions: ['pdf', 'xlsx', 'xls', 'csv', 'ods', 'doc', 'docx'] },
          { name: 'All files', extensions: ['*'] },
        ],
      });
      if (canceled || !filePath) {
        return { ok: false, cancelled: true };
      }
      const outPath = path.extname(filePath) ? filePath : `${filePath}.${ext}`;
      await fs.promises.writeFile(outPath, buffer);
      void shell.openPath(outPath);
      return { ok: true, filePath: outPath };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'Could not save file',
      };
    }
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

  ipcMain.handle('viswam-ott:playback-url', async (_event, scope, contentId) => {
    const found = ottOffline.getOfflineWithScope(userData(), scope || 'teacher', contentId);
    if (!found?.row) return null;
    await ensureOttPlaybackServer();
    return buildOttPlaybackHttpUrl(found.scope, contentId);
  });

  ipcMain.handle('viswam-ott:cast-url', async (_event, scope, contentId) => {
    const found = resolveOttPlaybackFile(scope || 'teacher', contentId);
    if (!found?.localPath) return null;
    const started = await offlineCastServer.start({ filePath: found.localPath });
    return started.url;
  });

  ipcMain.handle('viswam-ott:cast-stop', () => {
    offlineCastServer.close();
    return true;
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

const RANGE_RE = /^bytes=(\d+)-(\d*)$/i;
let ottPlaybackServer = null;
let ottPlaybackPort = 0;
let ottPlaybackServerReady = null;

function mimeForPlaybackPath(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp4' || ext === '.m4v') return 'video/mp4';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.mp3' || ext === '.m4a') return 'audio/mpeg';
  return 'application/octet-stream';
}

function resolveOttPlaybackFile(scope, contentId) {
  const userDataPath = app.getPath('userData');
  // Stay inside the requested account scope — never fall back across logins.
  const found = ottOffline.getOfflineWithScope(userDataPath, scope || 'teacher', contentId);
  if (!found?.row?.localPath) return null;
  const localPath = path.normalize(found.row.localPath);
  if (!fs.existsSync(localPath)) return null;
  return { ...found, localPath };
}

function serveLocalFileWithRange(req, res, filePath) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    res.writeHead(404);
    res.end();
    return;
  }

  const size = stat.size;
  const contentType = mimeForPlaybackPath(filePath);
  const range = req.headers.range;

  if (range) {
    const match = RANGE_RE.exec(String(range).trim());
    if (match) {
      const start = Number(match[1]);
      const end = match[2] ? Number(match[2]) : size - 1;
      if (Number.isFinite(start) && start >= 0 && start < size) {
        const safeEnd = Math.min(Number.isFinite(end) ? end : size - 1, size - 1);
        const chunk = safeEnd - start + 1;
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${safeEnd}/${size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': chunk,
          'Content-Type': contentType,
          'Cache-Control': 'no-store',
        });
        fs.createReadStream(filePath, { start, end: safeEnd }).pipe(res);
        return;
      }
    }
  }

  if (req.method === 'HEAD') {
    res.writeHead(200, {
      'Content-Length': size,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
    });
    res.end();
    return;
  }

  res.writeHead(200, {
    'Content-Length': size,
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
  });
  fs.createReadStream(filePath).pipe(res);
}

const offlineCastServer = createOfflineCastServer();

function ensureOttPlaybackServer() {
  if (ottPlaybackServerReady) return ottPlaybackServerReady;
  ottPlaybackServerReady = new Promise((resolve, reject) => {
    ottPlaybackServer = http.createServer((req, res) => {
      try {
        const url = new URL(req.url || '/', `http://127.0.0.1:${ottPlaybackPort || 0}`);
        if (url.pathname !== '/ott/play') {
          res.writeHead(404);
          res.end();
          return;
        }
        const scope = decodeURIComponent(url.searchParams.get('scope') || 'teacher');
        const contentId = decodeURIComponent(url.searchParams.get('id') || '');
        const found = resolveOttPlaybackFile(scope, contentId);
        if (!found?.localPath) {
          res.writeHead(404);
          res.end();
          return;
        }
        serveLocalFileWithRange(req, res, found.localPath);
      } catch {
        res.writeHead(500);
        res.end();
      }
    });
    ottPlaybackServer.on('error', reject);
    ottPlaybackServer.listen(0, '127.0.0.1', () => {
      ottPlaybackPort = ottPlaybackServer.address().port;
      resolve(ottPlaybackPort);
    });
  });
  return ottPlaybackServerReady;
}

function buildOttPlaybackHttpUrl(scope, contentId) {
  const q = new URLSearchParams({
    scope: String(scope || 'teacher'),
    id: String(contentId),
  });
  return `http://127.0.0.1:${ottPlaybackPort}/ott/play?${q.toString()}`;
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
    ottOffline.setApiBaseUrl(cfg.apiProxyTarget);

    await ensureOttPlaybackServer();
    registerOttOfflineIpc();
    castIpc = registerCastIpc({
      ipcMain,
      trusted(event) {
        const wc = mainWindow?.webContents;
        const frame = event.senderFrame;
        return !!wc && !wc.isDestroyed() && event.sender === wc && !!frame && frame === wc.mainFrame &&
          new URL(frame.url).origin === new URL(resolveStartUrl(cfg)).origin;
      },
      discover: combineTvDiscovery(
        createRememberingDiscovery({
          discover: discoverCastDevices,
          file: path.join(app.getPath('userData'), 'cast-tvs.json'),
        }),
        discoverDlnaRenderers,
      ),
    });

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
    // Closing the app ends the TV session too (V-S02: once the app is closed, playback is done).
    void castIpc?.stopAll();
    offlineCastServer.close();
    if (staticServer) {
      staticServer.close();
      staticServer = null;
    }
    if (apiProxyServer) {
      apiProxyServer.close();
      apiProxyServer = null;
    }
    if (ottPlaybackServer) {
      ottPlaybackServer.close();
      ottPlaybackServer = null;
      ottPlaybackPort = 0;
      ottPlaybackServerReady = null;
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
