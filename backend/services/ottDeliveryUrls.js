import { isCloudStorageEnabled, isSpacesPublicUrl } from './cloud-storage.js';
import {
  getBunnyConfig,
  isBunnyCdnConfigured,
  isBunnyCdnUrl,
  resolveContentDownloadUrl,
} from './bunnyOttService.js';
import { resolveOttVideoPublicUrl } from './ottVideoStorage.js';

/** True when the video has a stored origin (Spaces or dev/public file). */
function hasDownloadOrigin(content) {
  const downloadUrl = String(content?.downloadUrl || '').trim();
  if (downloadUrl) {
    if (isCloudStorageEnabled()) {
      return isSpacesPublicUrl(downloadUrl) || isBunnyCdnUrl(downloadUrl);
    }
    return true;
  }

  const fileUrl = String(content?.fileUrl || '').trim();
  if (isCloudStorageEnabled() && isSpacesPublicUrl(fileUrl)) return true;

  if (!isCloudStorageEnabled()) {
    const publicUrl = resolveOttVideoPublicUrl(fileUrl);
    return (
      publicUrl.startsWith('http://') ||
      publicUrl.startsWith('https://') ||
      Boolean(fileUrl)
    );
  }

  return false;
}

/**
 * Download URL returned to apps — served via Bunny CDN pull zone when BUNNY_CDN_HOSTNAME is set.
 * Origin remains DigitalOcean Spaces (or local dev); not the API droplet.
 */
export function resolveOttDownloadUrl(content) {
  if (!hasDownloadOrigin(content)) {
    const fileUrl = String(content?.fileUrl || '').trim();
    if (isCloudStorageEnabled() && isSpacesPublicUrl(fileUrl)) {
      return resolveContentDownloadUrl({ downloadUrl: fileUrl });
    }
    if (!isCloudStorageEnabled()) {
      const publicUrl = resolveOttVideoPublicUrl(fileUrl);
      if (publicUrl) return resolveContentDownloadUrl({ fileUrl: publicUrl });
    }
    return '';
  }

  return resolveContentDownloadUrl(content);
}

/** Relative API path for authenticated OTT file delivery (avoids broken CDN 404s). */
export function buildAuthenticatedOttDownloadServePath(role, contentId) {
  const id = String(contentId || '').trim();
  if (!id) return '';
  if (role === 'student') return `/api/student/ott/downloads/serve/${id}`;
  if (role === 'teacher') return `/api/teacher/ott/downloads/serve/${id}`;
  if (role === 'admin') return `/api/admin/ott/downloads/serve/${id}`;
  return '';
}

/** Map any stored/origin URL to the client-facing Bunny CDN download URL. */
export function toClientOttDownloadUrl(urlOrContent) {
  if (typeof urlOrContent === 'string') {
    const raw = urlOrContent.trim();
    if (!raw) return '';
    return resolveContentDownloadUrl({ downloadUrl: raw, contentChannel: 'ott' });
  }
  return resolveOttDownloadUrl(urlOrContent);
}

/** True when content has a Spaces-backed or public download origin. */
export function contentHasSpacesDownload(content) {
  if (content?.contentChannel !== 'ott') return false;
  return hasDownloadOrigin(content);
}

/** Resolve byte size for OTT download quota — local disk, origin URL, Bunny CDN, or upload metadata. */
export async function resolveOttContentBytes(content) {
  if (!content || typeof content !== 'object') return 0;

  const stored = Math.max(
    0,
    Number(content.size) || 0,
    Number(content.fileSizeBytes) || 0,
  );

  const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
  const { resolveContentFileSizeBytes, remoteUrlAccessible } = await import(
    '../utils/contentFileSize.js'
  );

  const mapped = mapContentMediaUrls({ ...content });
  const cdnUrl = toClientOttDownloadUrl(mapped);

  const candidates = [
    mapped.fileUrl,
    content.fileUrl,
    mapped.downloadUrl,
    content.downloadUrl,
    cdnUrl,
  ];

  const seen = new Set();
  for (const url of candidates) {
    const t = String(url || '').trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    const probed = await resolveContentFileSizeBytes(t);
    if (probed > 0) return probed;
    if (stored > 0 && (await remoteUrlAccessible(t))) return stored;
  }

  return stored;
}

export function assertOttDownloadUrlReady(content) {
  const url = resolveOttDownloadUrl(content);
  if (url) return url;

  if (String(content?.streamVideoId || '').trim()) {
    return '';
  }

  const { cdnHostname } = getBunnyConfig();
  let message;
  if (isCloudStorageEnabled()) {
    message = cdnHostname
      ? 'Download not ready — sync this video to cloud storage in OTT Studio (served via Bunny CDN).'
      : 'Download not ready — set BUNNY_CDN_HOSTNAME and sync this video in OTT Studio.';
  } else if (isBunnyCdnConfigured()) {
    message = 'Download URL missing. Re-upload the video or configure CLOUD_STORAGE_PROVIDER=spaces.';
  } else {
    message =
      'Download URL missing. Configure BUNNY_CDN_HOSTNAME + Spaces, or re-upload the video.';
  }

  const err = new Error(message);
  err.status = 404;
  err.code = 'DOWNLOAD_NOT_CONFIGURED';
  throw err;
}
