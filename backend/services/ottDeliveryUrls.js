import { isCloudStorageEnabled, isSpacesPublicUrl } from './cloud-storage.js';
import { resolveOttVideoPublicUrl } from './ottVideoStorage.js';

/**
 * Download URL for OTT offline saves — DigitalOcean Spaces when configured.
 * Never uses Bunny CDN (streaming uses Bunny Stream separately).
 */
export function resolveOttDownloadUrl(content) {
  const downloadUrl = String(content?.downloadUrl || '').trim();
  if (downloadUrl) {
    if (isCloudStorageEnabled() && !isSpacesPublicUrl(downloadUrl)) {
      return '';
    }
    return downloadUrl;
  }

  if (!isCloudStorageEnabled()) {
    const publicUrl = resolveOttVideoPublicUrl(content?.fileUrl || '');
    if (publicUrl.startsWith('http://') || publicUrl.startsWith('https://')) {
      return publicUrl;
    }
  }

  return '';
}

/** True when content has a Spaces-backed download URL (or dev fallback). */
export function contentHasSpacesDownload(content) {
  if (content?.contentChannel !== 'ott') return false;
  const u = String(content?.downloadUrl || '').trim();
  if (!u) {
    return !isCloudStorageEnabled() && Boolean(String(content?.fileUrl || '').trim());
  }
  if (isCloudStorageEnabled()) return isSpacesPublicUrl(u);
  return true;
}

export function assertOttDownloadUrlReady(content) {
  const url = resolveOttDownloadUrl(content);
  if (url) return url;
  const err = new Error(
    isCloudStorageEnabled()
      ? 'Download not ready — sync this video to DigitalOcean Spaces in OTT Studio (Sync to cloud).'
      : 'Download URL missing. Configure CLOUD_STORAGE_PROVIDER=spaces or re-upload the video.',
  );
  err.status = 404;
  err.code = 'DOWNLOAD_NOT_CONFIGURED';
  throw err;
}
