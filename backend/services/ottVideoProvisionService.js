import path from 'path';
import {
  getBunnyConfig,
  isBunnyStreamConfigured,
  resolveContentDownloadUrl,
  uploadVideoToBunnyStream,
  fetchVideoToBunnyStream,
} from './bunnyOttService.js';
import { isCloudStorageEnabled } from './cloud-storage.js';
import { readOttVideoBuffer, resolveOttVideoPublicUrl } from './ottVideoStorage.js';

/**
 * After OTT catalog save: mirror file to DigitalOcean Spaces (download) + Bunny Stream (playback).
 */
export async function provisionOttVideoAssets({ fileUrl, title, fileSizeBytes = 0 }) {
  const warnings = [];
  const result = {
    downloadUrl: '',
    streamVideoId: '',
    storageProvider: '',
    storageKey: '',
    warnings,
  };

  const rawUrl = String(fileUrl || '').trim();
  if (!rawUrl) {
    warnings.push('No file URL to provision');
    return result;
  }

  const alreadyOnCloud =
    rawUrl.startsWith('http://') || rawUrl.startsWith('https://');

  let videoData = null;
  try {
    videoData = await readOttVideoBuffer(rawUrl);
  } catch (err) {
    warnings.push(`Could not read video file: ${err?.message || err}`);
  }

  if (isCloudStorageEnabled()) {
    try {
      if (alreadyOnCloud) {
        result.downloadUrl = resolveContentDownloadUrl({}, rawUrl);
        result.storageProvider = process.env.CLOUD_STORAGE_PROVIDER || 'spaces';
      } else if (!videoData?.buffer) {
        throw new Error('Video bytes unavailable for Spaces upload');
      } else {
        const { uploadOttVideoBufferToSpaces } = await import('./cloud-storage.js');
        const ext = path.extname(rawUrl.split('?')[0] || '') || '.mp4';
        const uploaded = await uploadOttVideoBufferToSpaces({
          buffer: videoData.buffer,
          originalName: `${String(title || 'video').replace(/[^a-z0-9-_]/gi, '_')}${ext}`,
          mimeType: videoData.upstreamType || 'video/mp4',
        });
        result.downloadUrl = resolveContentDownloadUrl({}, uploaded.fileUrl);
        result.storageProvider = uploaded.storageProvider;
        result.storageKey = uploaded.storageKey;
      }
    } catch (err) {
      warnings.push(`DigitalOcean Spaces upload failed: ${err?.message || err}`);
    }
  } else {
    warnings.push(
      'DigitalOcean Spaces not configured — set CLOUD_STORAGE_PROVIDER=spaces and SPACES_* in .env',
    );
  }

  if (isBunnyStreamConfigured()) {
    try {
      let streamVideoId = '';
      if (videoData?.buffer) {
        const uploaded = await uploadVideoToBunnyStream({
          title,
          buffer: videoData.buffer,
          mimeType: videoData.upstreamType,
        });
        streamVideoId = uploaded.streamVideoId;
      } else {
        const publicUrl = resolveOttVideoPublicUrl(rawUrl);
        if (!publicUrl.startsWith('http://') && !publicUrl.startsWith('https://')) {
          throw new Error('No local file and no public URL for Bunny fetch');
        }
        const fetched = await fetchVideoToBunnyStream({ title, sourceUrl: publicUrl });
        streamVideoId = fetched.streamVideoId;
      }
      result.streamVideoId = streamVideoId;
      console.log('[OTT_PROVISION] Bunny Stream ok:', streamVideoId, title);
    } catch (err) {
      console.error('[OTT_PROVISION] Bunny Stream failed:', err?.message || err);
      warnings.push(`Bunny Stream upload failed: ${err?.message || err}`);
    }
  } else {
    warnings.push(
      'Bunny Stream not configured — set BUNNY_STREAM_LIBRARY_ID and BUNNY_STREAM_API_KEY in .env',
    );
  }

  const { cdnHostname } = getBunnyConfig();
  if (result.downloadUrl && cdnHostname && !result.downloadUrl.includes(cdnHostname)) {
    result.downloadUrl = resolveContentDownloadUrl({}, result.downloadUrl);
  }

  if (!result.downloadUrl && !isCloudStorageEnabled() && rawUrl) {
    result.downloadUrl = resolveContentDownloadUrl({}, rawUrl);
  }

  void fileSizeBytes;
  return result;
}

/** Apply provision results onto a Content mongoose document (OTT only). */
export async function applyOttProvisionToContent(doc, provision) {
  if (!doc || doc.contentChannel !== 'ott' || !provision) return doc;

  if (provision.downloadUrl) doc.downloadUrl = provision.downloadUrl;
  if (provision.streamVideoId) doc.streamVideoId = provision.streamVideoId;
  if (provision.downloadUrl && provision.streamVideoId) {
    doc.deliveryMode = 'hybrid';
  } else if (provision.streamVideoId) {
    doc.deliveryMode = 'stream';
  } else if (provision.downloadUrl) {
    doc.deliveryMode = 'download';
  }

  await doc.save();
  return doc;
}
