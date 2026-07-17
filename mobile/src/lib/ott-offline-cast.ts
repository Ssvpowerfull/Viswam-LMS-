import { NativeModules } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { ensureOttOfflineDir } from '@/src/lib/ott-offline';
import { isGoogleCastNativeAvailable, pickCastMediaUrl } from '@/src/lib/ott-cast-media';
import type { OfflineOttFile } from '@/src/lib/ott-offline';

type StaticServerCtor = new (options: {
  fileDir: string;
  nonLocal?: boolean;
  port?: number;
  stopInBackground?: boolean;
}) => {
  origin: string;
  start: () => Promise<string>;
  stop: () => Promise<void>;
};

let ServerClass: StaticServerCtor | null | undefined;
let activeServer: InstanceType<StaticServerCtor> | null = null;
let activeFileDir: string | null = null;

function getStaticServerClass(): StaticServerCtor | null {
  if (ServerClass !== undefined) return ServerClass;
  if (!NativeModules.ReactNativeStaticServer) {
    ServerClass = null;
    return null;
  }
  try {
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

/** Signed URLs (Bunny token auth) go stale - the TV would get a silent 403. */
function isExpiredSignedUrl(url: string): boolean {
  const match = /[?&]expires=(\d+)/i.exec(url);
  if (!match) return false;
  const expiresMs = Number(match[1]) * 1000;
  return Number.isFinite(expiresMs) && expiresMs < Date.now() + 60_000;
}

/** Build a Chromecast-friendly http URL for a downloaded OTT file on this device. */
export async function resolveOfflineCastMediaUrl(file: OfflineOttFile): Promise<string | null> {
  const remote = pickCastMediaUrl([file.sourceUrl]);
  if (remote && !isExpiredSignedUrl(remote)) return remote;

  if (!isGoogleCastNativeAvailable()) return null;

  const Server = getStaticServerClass();
  if (!Server) return null;

  const localPath = fsPathFromUri(file.localUri);
  const info = await FileSystem.getInfoAsync(file.localUri);
  if (!info.exists) return null;

  const fileName = fileNameFromPath(localPath);
  if (!fileName) return null;

  const ottDir = await ensureOttOfflineDir();
  const fileDir = fsPathFromUri(ottDir).replace(/\/$/, '');

  if (activeServer && activeFileDir === fileDir && activeServer.origin) {
    return `${activeServer.origin}/${encodeURI(fileName)}`;
  }

  await stopOfflineCastServer();

  activeServer = new Server({
    fileDir,
    nonLocal: true,
    port: 0,
    stopInBackground: false,
  });
  activeFileDir = fileDir;

  const origin = (await activeServer.start()).replace(/\/$/, '');
  return `${origin}/${encodeURI(fileName)}`;
}

export async function stopOfflineCastServer(): Promise<void> {
  if (!activeServer) return;
  try {
    await activeServer.stop();
  } catch {
    /* ignore */
  }
  activeServer = null;
  activeFileDir = null;
}
