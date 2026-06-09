import crypto from 'crypto';

/**
 * Bunny CDN (downloads) + Bunny Stream (playback).
 * Env:
 *   BUNNY_CDN_HOSTNAME          — pull zone host, e.g. cdn.viswam.com
 *   BUNNY_STREAM_LIBRARY_ID
 *   BUNNY_STREAM_API_KEY
 *   BUNNY_STREAM_TOKEN_SECRET   — optional signed playback
 */

export function getBunnyConfig() {
  return {
    cdnHostname: (process.env.BUNNY_CDN_HOSTNAME || '').trim().replace(/\/$/, ''),
    streamLibraryId: (process.env.BUNNY_STREAM_LIBRARY_ID || '').trim(),
    streamApiKey: (process.env.BUNNY_STREAM_API_KEY || '').trim(),
    streamTokenSecret: (process.env.BUNNY_STREAM_TOKEN_SECRET || '').trim(),
  };
}

/** Prefer explicit downloadUrl, then CDN-mapped fileUrl, then raw fileUrl. */
export function resolveContentDownloadUrl(content, mappedFileUrl = '') {
  const explicit = String(content?.downloadUrl || '').trim();
  if (explicit) return explicit;

  const raw = String(mappedFileUrl || content?.fileUrl || '').trim();
  if (!raw) return '';

  const { cdnHostname } = getBunnyConfig();
  if (!cdnHostname) return raw;

  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    try {
      const u = new URL(raw);
      if (u.hostname === cdnHostname || u.hostname.endsWith('.b-cdn.net')) {
        return raw;
      }
      // Spaces/S3 absolute URL → Bunny pull-zone CDN path (origin must be configured in Bunny dashboard)
      if (cdnHostname) {
        return `https://${cdnHostname}${u.pathname}${u.search}`;
      }
      return raw;
    } catch {
      /* fall through */
    }
  }

  const pathPart = raw.startsWith('/') ? raw : `/${raw}`;
  return `https://${cdnHostname}${pathPart}`;
}

function signBunnyStreamToken(videoId, expiresUnix, secret) {
  const payload = `${videoId}${expiresUnix}`;
  return crypto.createHash('sha256').update(`${secret}${payload}`).digest('hex');
}

/** Generate Bunny Stream embed / HLS playback URL for streamVideoId. */
export function generateStreamPlaybackUrl(streamVideoId) {
  const id = String(streamVideoId || '').trim();
  if (!id) {
    throw Object.assign(new Error('Stream not configured for this video'), {
      status: 404,
      code: 'STREAM_NOT_CONFIGURED',
    });
  }

  const { streamLibraryId, streamTokenSecret } = getBunnyConfig();
  if (!streamLibraryId) {
    throw Object.assign(
      new Error('Bunny Stream is not configured on the server. Set BUNNY_STREAM_LIBRARY_ID.'),
      { status: 503, code: 'STREAM_PROVIDER_UNAVAILABLE' },
    );
  }

  const expires = Math.floor(Date.now() / 1000) + 60 * 60 * 4;
  let url = `https://iframe.mediadelivery.net/embed/${streamLibraryId}/${id}`;

  if (streamTokenSecret) {
    const token = signBunnyStreamToken(id, expires, streamTokenSecret);
    url += `?token=${token}&expires=${expires}`;
  }

  return {
    playbackUrl: url,
    streamVideoId: id,
    libraryId: streamLibraryId,
    expiresAt: new Date(expires * 1000).toISOString(),
    provider: 'bunny_stream',
  };
}

export function contentHasStream(content) {
  return Boolean(String(content?.streamVideoId || '').trim());
}

export function contentHasDownload(content) {
  return Boolean(
    String(content?.downloadUrl || content?.fileUrl || '').trim() &&
      content?.contentChannel === 'ott',
  );
}

export function isBunnyStreamConfigured() {
  const { streamLibraryId, streamApiKey } = getBunnyConfig();
  return Boolean(streamLibraryId && streamApiKey);
}

/** Create Bunny Stream video object + upload binary (for Watch now). */
export async function uploadVideoToBunnyStream({ title, buffer, mimeType = 'video/mp4' }) {
  const { streamLibraryId, streamApiKey } = getBunnyConfig();
  if (!streamLibraryId || !streamApiKey) {
    throw new Error('Bunny Stream is not configured (BUNNY_STREAM_LIBRARY_ID / BUNNY_STREAM_API_KEY)');
  }

  const createRes = await fetch(
    `https://video.bunnycdn.com/library/${streamLibraryId}/videos`,
    {
      method: 'POST',
      headers: {
        AccessKey: streamApiKey,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title: String(title || 'Viswam OTT video').slice(0, 200) }),
    },
  );

  const createJson = await createRes.json().catch(() => ({}));
  if (!createRes.ok) {
    throw new Error(
      createJson?.message || createJson?.Message || `Bunny create failed (${createRes.status})`,
    );
  }

  const streamVideoId = String(createJson.guid || createJson.videoId || createJson.id || '').trim();
  if (!streamVideoId) {
    throw new Error('Bunny Stream did not return a video id');
  }

  const uploadRes = await fetch(
    `https://video.bunnycdn.com/library/${streamLibraryId}/videos/${streamVideoId}`,
    {
      method: 'PUT',
      headers: {
        AccessKey: streamApiKey,
        Accept: 'application/json',
        'Content-Type': mimeType || 'application/octet-stream',
      },
      body: buffer,
    },
  );

  if (!uploadRes.ok) {
    const uploadJson = await uploadRes.json().catch(() => ({}));
    throw new Error(
      uploadJson?.message || uploadJson?.Message || `Bunny upload failed (${uploadRes.status})`,
    );
  }

  return {
    streamVideoId,
    libraryId: streamLibraryId,
    provider: 'bunny_stream',
  };
}

/** Pull an already-public video URL into Bunny Stream (fallback when binary upload is not used). */
export async function fetchVideoToBunnyStream({ title, sourceUrl }) {
  const { streamLibraryId, streamApiKey } = getBunnyConfig();
  if (!streamLibraryId || !streamApiKey) {
    throw new Error('Bunny Stream is not configured');
  }

  const res = await fetch(`https://video.bunnycdn.com/library/${streamLibraryId}/videos/fetch`, {
    method: 'POST',
    headers: {
      AccessKey: streamApiKey,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      url: String(sourceUrl || '').trim(),
      title: String(title || 'Viswam OTT video').slice(0, 200),
    }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(json?.message || json?.Message || `Bunny fetch failed (${res.status})`);
  }

  const streamVideoId = String(json.id || json.guid || json.videoId || '').trim();
  if (!streamVideoId) {
    throw new Error('Bunny fetch did not return a video id');
  }

  return { streamVideoId, libraryId: streamLibraryId, provider: 'bunny_stream_fetch' };
}
