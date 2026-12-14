import path from 'path';
import Content from '../models/Content.js';
import {
  isBunnyStreamConfigured,
  contentHasStream,
  uploadVideoToBunnyStream,
  fetchVideoToBunnyStream,
} from './bunnyOttService.js';
import {
  isCloudStorageEnabled,
  isSpacesPublicUrl,
  signSpacesUrl,
} from './cloud-storage.js';
import { contentHasSpacesDownload } from './ottDeliveryUrls.js';
import { readOttVideoBuffer, resolveOttVideoPublicUrl } from './ottVideoStorage.js';

/**
 * Super-admin OTT upload: mirror to DigitalOcean Spaces (download origin) + Bunny Stream (streaming).
 * Clients receive download URLs via Bunny CDN (BUNNY_CDN_HOSTNAME), not the API droplet.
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

  let videoData = null;
  try {
    videoData = await readOttVideoBuffer(rawUrl);
  } catch (err) {
    warnings.push(`Could not read video file: ${err?.message || err}`);
  }

  // --- DigitalOcean Spaces (download path) ---
  if (isCloudStorageEnabled()) {
    try {
      if (isSpacesPublicUrl(rawUrl)) {
        result.downloadUrl = rawUrl;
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
        result.downloadUrl = uploaded.fileUrl;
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
    if (videoData?.buffer && rawUrl) {
      const publicUrl = resolveOttVideoPublicUrl(rawUrl);
      if (publicUrl.startsWith('http://') || publicUrl.startsWith('https://')) {
        result.downloadUrl = publicUrl;
        result.storageProvider = 'local';
      }
    }
  }

  // --- Bunny Stream (streaming path only) ---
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
        // Spaces files are private: Bunny gets a signed link it can fetch.
        const fetched = await fetchVideoToBunnyStream({ title, sourceUrl: signSpacesUrl(publicUrl) });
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

  void fileSizeBytes;
  return result;
}

function ottContentNeedsProvision(content) {
  return !contentHasStream(content) || !contentHasSpacesDownload(content);
}

/**
 * Ensure Spaces downloadUrl + Bunny streamVideoId exist (lazy sync on first play/download).
 */
export async function ensureOttContentFullyProvisioned(content) {
  if (!content || content.contentChannel !== 'ott') {
    throw Object.assign(new Error('OTT video not found'), { status: 404 });
  }
  if (!ottContentNeedsProvision(content)) {
    return { content, provisioned: false, warnings: [] };
  }

  const fileUrl = String(content.fileUrl || content.downloadUrl || '').trim();
  if (!fileUrl) {
    throw Object.assign(
      new Error('This video has no source file. Re-upload it in OTT Studio.'),
      { status: 404, code: 'FILE_NOT_FOUND' },
    );
  }

  const provision = await provisionOttVideoAssets({
    fileUrl: content.fileUrl || content.downloadUrl,
    title: content.title,
    fileSizeBytes: content.fileSizeBytes || content.size || 0,
  });

  const merged = {
    downloadUrl: provision.downloadUrl || content.downloadUrl || '',
    streamVideoId: provision.streamVideoId || content.streamVideoId || '',
    storageProvider: provision.storageProvider || content.storageProvider || '',
    storageKey: provision.storageKey || content.storageKey || '',
    warnings: provision.warnings || [],
  };

  const doc = await Content.findById(content._id);
  if (doc) {
    await applyOttProvisionToContent(doc, merged);
  } else {
    await Content.updateOne(
      { _id: content._id },
      {
        $set: {
          downloadUrl: merged.downloadUrl,
          streamVideoId: merged.streamVideoId,
          storageProvider: merged.storageProvider,
          storageKey: merged.storageKey,
          deliveryMode: 'hybrid',
          downloadable: true,
          streamable: true,
        },
      },
    );
  }

  const updated = await Content.findById(content._id).lean();
  const ready = updated || { ...content, ...merged, deliveryMode: 'hybrid' };

  console.log('[OTT_PROVISION] full sync', String(content._id), {
    streamVideoId: ready.streamVideoId || null,
    downloadUrl: ready.downloadUrl ? 'spaces' : null,
  });

  return { content: ready, provisioned: true, warnings: merged.warnings };
}

/** @deprecated Use ensureOttContentFullyProvisioned */
export async function ensureOttContentHasStreamVideoId(content) {
  const result = await ensureOttContentFullyProvisioned(content);
  if (!contentHasStream(result.content)) {
    const hint =
      result.warnings?.filter(Boolean).join(' · ') ||
      'In Super Admin → OTT Studio, click Sync to cloud for this video.';
    throw Object.assign(
      new Error(`Streaming ID not available for this video. ${hint}`),
      {
        status: 404,
        code: 'STREAM_NOT_CONFIGURED',
        data: { warnings: result.warnings || [] },
      },
    );
  }
  return { content: result.content, provisioned: result.provisioned };
}

/** Apply provision results onto a Content mongoose document (OTT only). */
export async function applyOttProvisionToContent(doc, provision) {
  if (!doc || doc.contentChannel !== 'ott' || !provision) return doc;

  if (provision.downloadUrl) doc.downloadUrl = provision.downloadUrl;
  if (provision.streamVideoId) doc.streamVideoId = provision.streamVideoId;
  if (provision.storageProvider) doc.storageProvider = provision.storageProvider;
  if (provision.storageKey) doc.storageKey = provision.storageKey;

  doc.deliveryMode = 'hybrid';
  doc.downloadable = true;
  doc.streamable = true;

  await doc.save();
  return doc;
}
