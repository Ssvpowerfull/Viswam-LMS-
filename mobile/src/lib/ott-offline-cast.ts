import * as FileSystem from 'expo-file-system/legacy';
import GoogleCast, { type CastSession } from 'react-native-google-cast';
import { isGoogleCastNativeAvailable } from '@/src/lib/ott-cast-media';
import type { OfflineOttFile } from '@/src/lib/ott-offline';

type StaticServerCtor = new (options: {
  fileDir: string;
  nonLocal?: boolean;
  port?: number;
  stopInBackground?: boolean;
  extraConfig?: string;
}) => {
  origin: string;
  start: () => Promise<string>;
  stop: () => Promise<void>;
};

let ServerClass: StaticServerCtor | null | undefined;
let activeServer: InstanceType<StaticServerCtor> | null = null;
let activeFileDir: string | null = null;
let activeFileName: string | null = null;
let pendingOperation: Promise<unknown> = Promise.resolve();
/** C-02: listeners that stop the server once the TV no longer plays this file. */
let castWatchers: Array<{ remove: () => void }> = [];

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = pendingOperation.then(operation, operation);
  pendingOperation = result.catch(() => undefined);
  return result;
}

function getStaticServerClass(): StaticServerCtor | null {
  if (ServerClass !== undefined) return ServerClass;
  try {
    // This library loads its native module through TurboModuleRegistry.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ServerClass = require('@dr.pogodin/react-native-static-server').default as StaticServerCtor;
  } catch {
    ServerClass = null;
  }
  return ServerClass;
}

function fsPathFromUri(uri: string): string {
  const trimmed = uri.trim();
  if (!trimmed) return trimmed;
  if (trimmed.startsWith('file://')) {
    try {
      return decodeURIComponent(trimmed.slice('file://'.length));
    } catch {
      return trimmed.slice('file://'.length);
    }
  }
  return trimmed;
}

function fileNameFromPath(path: string): string {
  const parts = path.split('/').filter(Boolean);
  return parts[parts.length - 1] || '';
}

/** Build a Chromecast-friendly http URL for a downloaded OTT file on this device. */
export async function resolveOfflineCastMediaUrl(file: OfflineOttFile): Promise<string | null> {
  return serialize(() => prepareOfflineCastMediaUrl(file));
}

async function prepareOfflineCastMediaUrl(file: OfflineOttFile): Promise<string | null> {
  if (!isGoogleCastNativeAvailable()) return null;

  const Server = getStaticServerClass();
  if (!Server) return null;

  const localPath = fsPathFromUri(file.localUri);
  if (!localPath.startsWith('/')) return null;
  const info = await FileSystem.getInfoAsync(`file://${localPath}`);
  if (!info.exists) return null;

  const fileName = fileNameFromPath(localPath);
  if (!fileName) return null;

  const fileDir = localPath.slice(0, localPath.lastIndexOf('/'));
  if (!fileDir) return null;

  if (activeServer && activeFileDir === fileDir && activeFileName === fileName && activeServer.origin) {
    return `${activeServer.origin}/${encodeURIComponent(fileName)}`;
  }

  await stopServer();

  activeServer = new Server({
    fileDir,
    nonLocal: true,
    port: 0,
    stopInBackground: false,
    extraConfig: `mimetype.assign = ( ".mp4" => "video/mp4" )
server.modules += ( "mod_access", "mod_setenv" )
setenv.add-response-header = (
  "Access-Control-Allow-Origin" => "*",
  "Access-Control-Allow-Headers" => "Range",
  "Access-Control-Expose-Headers" => "Content-Length, Content-Range, Accept-Ranges"
)
$HTTP["url"] != ${JSON.stringify(`/${fileName}`)} { url.access-deny = ( "" ) }`,
  });
  activeFileDir = fileDir;
  activeFileName = fileName;

  try {
    const origin = (await activeServer.start()).replace(/\/$/, '');
    const host = new URL(origin).hostname.toLowerCase();
    if (host === 'localhost' || host === '0.0.0.0' || host.startsWith('127.') || host === '[::1]') {
      await stopServer();
      return null;
    }
    return `${origin}/${encodeURIComponent(fileName)}`;
  } catch (error) {
    await stopServer();
    throw error;
  }
}

export async function stopOfflineCastServer(): Promise<void> {
  return serialize(stopServer);
}

/**
 * C-02: the player screen is closing. If a Cast session is playing from this server, keep it running and stop
 * it when the session ends or the TV switches to other media; otherwise stop it now. The server still dies if
 * SkillHour is closed or iOS suspends it (V-S02: once the app is closed, playback ends).
 */
export async function releaseOfflineCastServer(): Promise<void> {
  return serialize(async () => {
    if (!activeServer || !activeServer.origin || !activeFileName) return;
    const servedUrl = `${activeServer.origin}/${encodeURIComponent(activeFileName)}`;
    let session: CastSession | null = null;
    try {
      session = isGoogleCastNativeAvailable()
        ? await GoogleCast.getSessionManager().getCurrentCastSession()
        : null;
    } catch (error) {
      console.warn('Offline cast: could not read the Cast session; stopping the file server', error);
    }
    if (!session) {
      await stopServer();
      return;
    }
    clearCastWatchers();
    const stopLater = () => void stopOfflineCastServer();
    castWatchers.push(GoogleCast.getSessionManager().onSessionEnded(stopLater));
    castWatchers.push(
      session.client.onMediaStatusUpdated((status) => {
        const playing = status?.mediaInfo?.contentUrl;
        if (playing && playing !== servedUrl) stopLater();
      }),
    );
  });
}

function clearCastWatchers() {
  for (const watcher of castWatchers) watcher.remove();
  castWatchers = [];
}

async function stopServer(): Promise<void> {
  clearCastWatchers();
  if (!activeServer) return;
  try {
    await activeServer.stop();
  } catch {
    /* ignore */
  }
  activeServer = null;
  activeFileDir = null;
  activeFileName = null;
}
