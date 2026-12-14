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

let cachedStreamCdnHostname = '';

function hostnameFromPossibleUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  try {
    if (value.startsWith('http://') || value.startsWith('https://')) {
      return normalizeCdnHostname(new URL(value).hostname);
    }
  } catch {
    /* ignore */
  }
  return normalizeCdnHostname(value);
}

/**
 * Resolve Bunny Stream pull-zone hostname (vz-*.b-cdn.net).
 * Never fall back to BUNNY_CDN_HOSTNAME — that is the downloads pull zone and will 404 for Stream MP4s.
 */
export async function resolveStreamCdnHostname(streamVideoId = '') {
  const explicit = normalizeCdnHostname(process.env.BUNNY_STREAM_CDN_HOSTNAME || '');
  if (explicit) return explicit;
  if (cachedStreamCdnHostname) return cachedStreamCdnHostname;

  const { streamLibraryId, streamApiKey } = getBunnyConfig();
  if (!streamLibraryId || !streamApiKey) return '';

  try {
    const libRes = await fetch(`https://video.bunnycdn.com/library/${streamLibraryId}`, {
      headers: { AccessKey: streamApiKey, Accept: 'application/json' },
    });
    const libJson = await libRes.json().catch(() => ({}));
    const fromLib = hostnameFromPossibleUrl(
      libJson.CdnHostname || libJson.cdnHostname || libJson.Hostname || libJson.hostname,
    );
    if (fromLib) {
      cachedStreamCdnHostname = fromLib;
      return fromLib;
    }
  } catch {
    /* fall through */
  }

  // Library GET often omits CdnHostname — infer from a video thumbnail URL.
  try {
    const videoId = String(streamVideoId || '').trim();
    const videoUrl = videoId
      ? `https://video.bunnycdn.com/library/${streamLibraryId}/videos/${videoId}`
      : `https://video.bunnycdn.com/library/${streamLibraryId}/videos?page=1&itemsPerPage=1&orderBy=date`;
    const vidRes = await fetch(videoUrl, {
      headers: { AccessKey: streamApiKey, Accept: 'application/json' },
    });
    const vidJson = await vidRes.json().catch(() => ({}));
    const video = vidJson?.guid ? vidJson : (vidJson.items || vidJson.Items || [])[0] || {};
    const fromThumb = hostnameFromPossibleUrl(
      video.thumbnailUrl || video.ThumbnailUrl || video.thumbnailFileName,
    );
    if (fromThumb && fromThumb.includes('b-cdn.net')) {
      cachedStreamCdnHostname = fromThumb;
      return fromThumb;
    }
  } catch {
    /* fall through */
  }

  return '';
}

/** Public HTTPS URL Chromecast / Google Cast can load (not LMS proxy or embed). */
export function pickOttCastPlaybackUrl(payload) {
  const candidates = [
    ...(Array.isArray(payload?.mp4Urls) ? payload.mp4Urls : []),
    payload?.mp4Url,
    payload?.hlsUrl,
    payload?.nativePlaybackUrl,
    payload?.downloadUrl,
    payload?.fileUrl,
  ]
    .map((u) => String(u || '').trim())
    .filter(Boolean);

  const seen = new Set();
  for (const url of candidates) {
    if (seen.has(url)) continue;
    seen.add(url);
    const lower = url.toLowerCase();
    if (lower.includes('iframe.mediadelivery.net')) continue;
    if (lower.includes('/embed/')) continue;
    if (lower.includes('/content-download?')) continue;
    if (/\/api\/(student|teacher|admin)\//i.test(lower)) continue;
    if (/\/play_(240|360|480|1080)p\.mp4/i.test(lower)) continue;
    if (
      lower.includes('.b-cdn.net') ||
      lower.includes('cdn.viswam.com') ||
      lower.includes('.mp4') ||
      lower.includes('.m3u8') ||
      lower.includes('mediadelivery.net/play_') ||
      lower.includes('/uploads/content/')
    ) {
      return url;
    }
  }
  return null;
}

function buildBunnyStreamMediaUrls(videoId, streamCdn, tokenQuery = '') {
  const id = String(videoId || '').trim();
  if (!id || !streamCdn) {
    return { hlsUrl: '', mp4Urls: [] };
  }
  const hlsUrl = `https://${streamCdn}/${id}/playlist.m3u8${tokenQuery}`;
  // The library keeps one MP4 fallback: 720p. Lower and higher play_* files are not published.
  const mp4Urls = [`https://${streamCdn}/${id}/play_720p.mp4${tokenQuery}`];
  return { hlsUrl, mp4Urls };
}

/** Generate Bunny Stream embed / HLS / MP4 playback URLs for streamVideoId. */
export async function generateStreamPlaybackUrl(streamVideoId) {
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

  const streamCdn = await resolveStreamCdnHostname(id);
  const { hlsUrl, mp4Urls } = buildBunnyStreamMediaUrls(id, streamCdn, tokenQuery);
  const mp4Url = mp4Urls[0] || '';

  const playback = {
    playbackUrl: url,
    hlsUrl: hlsUrl || undefined,
    mp4Url: mp4Url || undefined,
    mp4Urls: mp4Urls.length ? mp4Urls : undefined,
    nativePlaybackUrl: mp4Url || hlsUrl || url,
    streamVideoId: id,
    streamCdnHostname: streamCdn || undefined,
    // Bunny's auto thumbnail beside the video, signed like it: the TV shows it while loading or paused.
    thumbnailUrl: streamCdn ? `https://${streamCdn}/${id}/thumbnail.jpg${tokenQuery}` : undefined,
    libraryId: streamLibraryId,
    expiresAt: new Date(expires * 1000).toISOString(),
    provider: 'bunny_stream',
  };
  const castUrl = pickOttCastPlaybackUrl(playback);
  return castUrl ? { ...playback, castUrl } : playback;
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

/** Permanently delete a Bunny Stream video (F-9). A 404 means it is already gone. */
export async function deleteBunnyStreamVideo(streamVideoId) {
  const { streamLibraryId, streamApiKey } = getBunnyConfig();
  if (!streamLibraryId || !streamApiKey) {
    throw new Error('Bunny Stream is not configured, so the stream copy could not be deleted.');
  }
  const res = await fetch(
    `https://video.bunnycdn.com/library/${streamLibraryId}/videos/${encodeURIComponent(streamVideoId)}`,
    { method: 'DELETE', headers: { AccessKey: streamApiKey, Accept: 'application/json' } },
  );
  if (res.ok || res.status === 404) return;
  const body = await res.json().catch(() => ({}));
  throw new Error(`Bunny Stream delete failed (${res.status})${body?.message || body?.Message ? `: ${body.message || body.Message}` : ''}`);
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
