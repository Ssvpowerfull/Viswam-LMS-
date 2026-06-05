const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, Menu, shell, dialog, session } = require('electron');

require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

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
    /** Live Vercel UI + direct API (preload); needs webSecurity off for http API from https page. */
    useLiveWebWithDirectApi: !useBundledWeb,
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

async function startBundledStaticServer(port) {
  const distDir = bundledDistDir();
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    throw new Error(
      `Bundled web not found at ${distDir}. Run: npm run build:client`,
    );
  }

  const express = require('express');
  const serverApp = express();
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
      // HTTPS Vercel page must call http://206.189.179.75:5000 (same as mobile app).
      webSecurity: !cfg.useLiveWebWithDirectApi,
    },
  });

  mainWindow.webContents.setUserAgent(
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 VISWAM-LMS-Desktop/1.0',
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
                'OTT videos: download in the mobile Android app for offline playback.',
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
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

    await session.defaultSession.clearCache();
    session.defaultSession.setPermissionRequestHandler((_wc, _perm, callback) => {
      callback(true);
    });

    if (cfg.useBundledWeb) {
      try {
        await startBundledStaticServer(cfg.bundledWebPort);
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
