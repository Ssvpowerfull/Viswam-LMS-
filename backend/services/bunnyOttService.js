import crypto from 'crypto';

/**
 * Bunny CDN (downloads) + Bunny Stream (playback).
 * Env:
 *   BUNNY_CDN_HOSTNAME          — pull zone host, e.g. cdn.viswam.com
 *   BUNNY_STREAM_LIBRARY_ID
 *   BUNNY_STREAM_API_KEY
 *   BUNNY_STREAM_TOKEN_SECRET   — optional signed playback
 */

function normalizeCdnHostname(raw) {
  let host = String(raw || '').trim();
  if (!host) return '';
  if (host.startsWith('https://')) host = host.slice(8);
  else if (host.startsWith('http://')) host = host.slice(7);
  host = host.split('/')[0] || '';
  return host.replace(/\/+$/, '').trim();
}

export function getBunnyConfig() {
  const cdnHostname = normalizeCdnHostname(process.env.BUNNY_CDN_HOSTNAME);
  return {
    cdnHostname,
    streamLibraryId: (process.env.BUNNY_STREAM_LIBRARY_ID || '').trim(),
    streamApiKey: (process.env.BUNNY_STREAM_API_KEY || '').trim(),
    streamTokenSecret: (process.env.BUNNY_STREAM_TOKEN_SECRET || '').trim(),
  };
}

export function isBunnyCdnConfigured() {
  return Boolean(getBunnyConfig().cdnHostname);
}

export function isBunnyCdnUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return false;
  const { cdnHostname } = getBunnyConfig();
  try {
    const host = new URL(raw).hostname.toLowerCase();
    if (cdnHostname && host === cdnHostname.toLowerCase()) return true;
    return host.endsWith('.b-cdn.net');
  } catch {
    return false;
  }
}

/**
 * Bunny pull-zone origin is often `http://host:5000/uploads` while stored file URLs
 * use `/uploads/content/...`. CDN request paths must be relative to that origin folder.
 * Set BUNNY_CDN_ORIGIN_PREFIX= (empty) when origin is the API root without /uploads.
 */
export function bunnyCdnRequestPath(pathname) {
  const path = String(pathname || '/').trim() || '/';
  const configured = process.env.BUNNY_CDN_ORIGIN_PREFIX;
  const prefix =
    configured !== undefined
      ? String(configured).trim()
      : '/uploads';
  if (!prefix || prefix === '/') return path.startsWith('/') ? path : `/${path}`;
  const normalized = prefix.startsWith('/') ? prefix : `/${prefix}`;
  if (path === normalized) return '/';
  if (path.startsWith(`${normalized}/`)) {
    const rest = path.slice(normalized.length);
    return rest.startsWith('/') ? rest : `/${rest}`;
  }
  return path.startsWith('/') ? path : `/${path}`;
}

/**
 * Map Spaces, droplet, or API media URLs to the Bunny pull-zone hostname.
 * Origin files stay on Spaces; clients download via Bunny DNS (BUNNY_CDN_HOSTNAME).
 */
export function mapUrlToBunnyCdnDownload(rawUrl) {
  const raw = String(rawUrl || '').trim();
  if (!raw) return '';

  const { cdnHostname } = getBunnyConfig();
  if (!cdnHostname) return raw;
  if (isBunnyCdnUrl(raw)) return raw;

  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    try {
      const u = new URL(raw);
      const cdnPath = bunnyCdnRequestPath(u.pathname);
      return `https://${cdnHostname}${cdnPath}${u.search}`;
    } catch {
      return raw;
    }
  }

  const pathPart = raw.startsWith('/') ? raw : `/${raw}`;
  const cdnPath = bunnyCdnRequestPath(pathPart);
  return `https://${cdnHostname}${cdnPath}`;
}

/** Client-facing OTT download URL — Bunny CDN when configured, else origin URL. */
export function resolveContentDownloadUrl(content, mappedFileUrl = '') {
  const explicit = String(content?.downloadUrl || '').trim();
  const origin = explicit || String(mappedFileUrl || content?.fileUrl || '').trim();
  if (!origin) return '';
  return mapUrlToBunnyCdnDownload(origin);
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
  let tokenQuery = '';

  if (streamTokenSecret) {
    const token = signBunnyStreamToken(id, expires, streamTokenSecret);
    tokenQuery = `?token=${token}&expires=${expires}`;
    url += tokenQuery;
  }

  const hlsUrl = buildBunnyStreamHlsUrl(id, expires, tokenQuery);

  return {
    playbackUrl: url,
    hlsUrl: hlsUrl || undefined,
    nativePlaybackUrl: hlsUrl || url,
    streamVideoId: id,
    libraryId: streamLibraryId,
    expiresAt: new Date(expires * 1000).toISOString(),
    provider: 'bunny_stream',
  };
}

/** HLS for native players (Android TV / mobile expo-av) — iframe embed crashes many TV WebViews. */
function buildBunnyStreamHlsUrl(videoId, expiresUnix, tokenQuery = '') {
  const id = String(videoId || '').trim();
  if (!id) return '';

  const { cdnHostname } = getBunnyConfig();
  const streamCdn = normalizeCdnHostname(
    process.env.BUNNY_STREAM_CDN_HOSTNAME || cdnHostname || '',
  );
  if (!streamCdn) return '';

  return `https://${streamCdn}/${id}/playlist.m3u8${tokenQuery}`;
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
