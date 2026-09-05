/**
 * Resolve stored media paths to public URLs (Cloudflare CDN / R2 custom domain).
 * Absolute https URLs (including existing CDN links) are never rewritten.
 */

import { isOttVideoUploadPath, ottVideoPublicBase } from '../services/ottVideoStorage.js';
import { mapUrlToBunnyCdnDownload } from '../services/bunnyOttService.js';

const CDN_BASE =
  process.env.CDN_PUBLIC_BASE_URL ||
  process.env.S3_PUBLIC_BASE_URL ||
  process.env.SPACES_PUBLIC_BASE_URL ||
  '';

const CDN_HOSTS = (process.env.CDN_HOST_ALLOWLIST || '')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

const DEFAULT_CDN_HOST_PATTERNS = [
  'cloudflare.com',
  'cloudflarestorage.com',
  'r2.dev',
  'r2.cloudflarestorage.com',
  'b-cdn.net',
];

/** Store `/uploads/content/...` in Mongo even when the client uploaded via a full API URL. */
export function normalizeStoredUploadPath(fileUrl) {
  const raw = String(fileUrl || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/uploads/')) return raw;
  try {
    const pathname = new URL(raw).pathname;
    const idx = pathname.indexOf('/uploads/');
    if (idx >= 0) return pathname.slice(idx);
  } catch {
    /* relative path */
  }
  return raw;
}

export function isAbsoluteMediaUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const t = url.trim();
  return t.startsWith('http://') || t.startsWith('https://') || t.startsWith('//');
}

export function isCdnHostedUrl(url) {
  if (!isAbsoluteMediaUrl(url)) return false;
  try {
    const host = new URL(url.startsWith('//') ? `https:${url}` : url).hostname.toLowerCase();
    if (CDN_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return true;
    return DEFAULT_CDN_HOST_PATTERNS.some(
      (p) => host === p || host.endsWith(`.${p}`),
    );
  } catch {
    return false;
  }
}

/** Prefix /uploads/... with CDN when configured; leave CDN/API absolute URLs unchanged. */
export function toPublicMediaUrl(url) {
  if (!url || typeof url !== 'string') return url || '';
  const raw = url.trim();
  if (!raw) return '';
  if (raw.startsWith('//')) return `https:${raw}`;
  if (isAbsoluteMediaUrl(raw)) return raw;

  const base = CDN_BASE.replace(/\/+$/, '');
  if (base && raw.startsWith('/uploads/')) {
    return `${base}${raw}`;
  }

  const videoBase = ottVideoPublicBase();
  if (videoBase && isOttVideoUploadPath(raw)) {
    return `${videoBase}${raw}`;
  }

  return raw;
}

export function mapContentMediaUrls(content) {
  if (!content || typeof content !== 'object') return content;
  const row = { ...content };
  if (row.fileUrl) row.fileUrl = toPublicMediaUrl(row.fileUrl);
  if (row.thumbnailUrl) row.thumbnailUrl = toPublicMediaUrl(row.thumbnailUrl);
  if (row.subtitleUrl) row.subtitleUrl = toPublicMediaUrl(row.subtitleUrl);
  if (row.downloadUrl && row.contentChannel === 'ott') {
    row.downloadUrl = mapUrlToBunnyCdnDownload(row.downloadUrl);
  }
  if (Array.isArray(row.fileUrls)) {
    row.fileUrls = row.fileUrls.map((u) => toPublicMediaUrl(u));
  }
  return row;
}
