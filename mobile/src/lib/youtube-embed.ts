import { extractYouTubeVideoId } from '@/src/lib/learning-path-content';
import { WEB_APP_URL } from '@/src/lib/api';

/** Origin YouTube uses as Referer when the embed is loaded from HTML (avoids Error 153 / black player). */
export function youtubeEmbedBaseUrl(): string {
  const base = String(WEB_APP_URL || 'https://viswam-lms-frontend.vercel.app').replace(/\/$/, '');
  return `${base}/`;
}

export function getYouTubeEmbedPlaybackUrl(rawUrl: string): string | null {
  const videoId = extractYouTubeVideoId(rawUrl);
  if (!videoId) return null;
  const params = new URLSearchParams({
    rel: '0',
    modestbranding: '1',
    playsinline: '1',
    fs: '1',
  });
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?${params.toString()}`;
}

export function buildYouTubeEmbedHtml(rawUrl: string): string | null {
  const src = getYouTubeEmbedPlaybackUrl(rawUrl);
  if (!src) return null;
  const safe = src.replace(/"/g, '&quot;');
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <style>
    html, body {
      margin: 0;
      padding: 0;
      background: #000;
      width: 100%;
      height: 100%;
      overflow: hidden;
    }
    iframe {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
    }
  </style>
</head>
<body>
  <iframe
    src="${safe}"
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
    allowfullscreen
    referrerpolicy="strict-origin-when-cross-origin"
  ></iframe>
</body>
</html>`;
}
