import fs from 'fs/promises';
import { createReadStream } from 'fs';
import path from 'path';
import crypto from 'crypto';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';

// Read on use: index.js loads .env after the imports run, so a load-time constant would always be 'local'.
const currentStorageProvider = () => String(process.env.CLOUD_STORAGE_PROVIDER || 'local').toLowerCase();

function buildS3Client() {
  const region = process.env.AWS_REGION || process.env.SPACES_REGION || 'us-east-1';
  const endpoint = process.env.S3_ENDPOINT || process.env.SPACES_ENDPOINT;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID || process.env.SPACES_KEY;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.SPACES_SECRET;
  if (!accessKeyId || !secretAccessKey) {
    throw new Error('Missing S3/Spaces credentials');
  }
  return new S3Client({
    region,
    endpoint: endpoint || undefined,
    forcePathStyle: !!endpoint,
    credentials: { accessKeyId, secretAccessKey },
  });
}

function getBucket() {
  const bucket = process.env.S3_BUCKET || process.env.SPACES_BUCKET;
  if (!bucket) throw new Error('Missing S3_BUCKET/SPACES_BUCKET');
  return bucket;
}

function getPublicBaseUrl() {
  return (
    process.env.CDN_PUBLIC_BASE_URL ||
    process.env.S3_PUBLIC_BASE_URL ||
    process.env.SPACES_PUBLIC_BASE_URL ||
    ''
  );
}

export function getSpacesPublicBaseUrl() {
  return String(getPublicBaseUrl()).trim().replace(/\/+$/, '');
}

/** True when URL points at DigitalOcean Spaces (or configured Spaces public base). */
export function isSpacesPublicUrl(url) {
  const u = String(url || '').trim();
  if (!u) return false;
  const base = getSpacesPublicBaseUrl();
  if (base && u.startsWith(base)) return true;
  try {
    const host = new URL(u).hostname.toLowerCase();
    return host.includes('digitaloceanspaces.com') || host.endsWith('.cdn.digitaloceanspaces.com');
  } catch {
    return false;
  }
}

/**
 * AWS SigV4 query-string signature for a GET (what S3 calls a presigned URL); Spaces speaks the same protocol.
 * Pure: everything it needs is passed in, so it is checked against AWS's published example.
 */
export function presignGetUrl({ url, accessKeyId, secretAccessKey, region, now = new Date(), expiresIn }) {
  const u = new URL(url);
  const amzDate = now.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const day = amzDate.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const enc = (v) => encodeURIComponent(v).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const path = u.pathname.split('/').map((seg) => enc(decodeURIComponent(seg))).join('/');
  const params = {
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${scope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expiresIn),
    'X-Amz-SignedHeaders': 'host',
  };
  const query = Object.keys(params).sort().map((k) => `${enc(k)}=${enc(params[k])}`).join('&');
  const canonical = ['GET', path, query, `host:${u.host}`, '', 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const hash = (v) => crypto.createHash('sha256').update(v).digest('hex');
  const hmac = (key, v) => crypto.createHmac('sha256', key).update(v).digest();
  const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, hash(canonical)].join('\n');
  const key = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, day), region), 's3'), 'aws4_request');
  const signature = crypto.createHmac('sha256', key).update(toSign).digest('hex');
  return `${u.origin}${path}?${query}&X-Amz-Signature=${signature}`;
}

const SIGN_WINDOW_SECONDS = 60 * 60;
/** Signed links last 6-7 h and stay identical for an hour, so apps can still cache images. */
const SIGNED_LINK_MIN_SECONDS = 6 * 60 * 60;

/**
 * Spaces files are private: turn a stored Spaces address (from our bucket) into a short-lived signed link.
 * Anything else, including an already signed link, comes back unchanged.
 */
export function signSpacesUrl(url, now = new Date()) {
  const base = getSpacesPublicBaseUrl();
  const raw = String(url || '');
  if (!base || !raw.startsWith(`${base}/`) || raw.includes('?')) return url;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID || process.env.SPACES_KEY;
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || process.env.SPACES_SECRET;
  const region = process.env.AWS_REGION || process.env.SPACES_REGION;
  if (!accessKeyId || !secretAccessKey || !region) return url;
  // A CDN address cannot carry a Spaces signature; sign the origin address instead.
  const origin = raw.replace('.cdn.digitaloceanspaces.com', '.digitaloceanspaces.com');
  const windowStart = Math.floor(now.getTime() / 1000 / SIGN_WINDOW_SECONDS) * SIGN_WINDOW_SECONDS;
  return presignGetUrl({
    url: origin,
    accessKeyId,
    secretAccessKey,
    region,
    now: new Date(windowStart * 1000),
    expiresIn: SIGNED_LINK_MIN_SECONDS + SIGN_WINDOW_SECONDS,
  });
}

/** A signed link sent back by an app (e.g. a saved form) is stored as the plain address again. */
export function unsignSpacesUrl(url) {
  const raw = String(url || '');
  const base = getSpacesPublicBaseUrl();
  const plainBase = base.replace('.cdn.digitaloceanspaces.com', '.digitaloceanspaces.com');
  if (!raw.includes('X-Amz-Signature=') || !(raw.startsWith(`${base}/`) || raw.startsWith(`${plainBase}/`))) return url;
  const plain = raw.split('?')[0];
  return plainBase !== base && plain.startsWith(`${plainBase}/`) ? base + plain.slice(plainBase.length) : plain;
}

export function isCloudStorageEnabled() {
  const provider = currentStorageProvider();
  return provider === 's3' || provider === 'spaces';
}

async function uploadBufferToS3({ buffer, key, mimeType }) {
  const client = buildS3Client();
  const bucket = getBucket();
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: buffer,
      ContentType: mimeType || 'application/octet-stream',
    }),
  );
  const base = getPublicBaseUrl();
  const fileUrl = base ? `${base.replace(/\/+$/, '')}/${key}` : `s3://${bucket}/${key}`;
  return {
    fileUrl,
    storageProvider: currentStorageProvider(),
    storageKey: key,
    shouldDeleteLocal: true,
  };
}

/** Stream large files to S3/Spaces without loading the full file into memory. */
async function uploadFileStreamToS3({ localPath, key, mimeType }) {
  const client = buildS3Client();
  const bucket = getBucket();
  const stream = createReadStream(localPath);
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: stream,
      ContentType: mimeType || 'application/octet-stream',
    }),
  );
  const base = getPublicBaseUrl();
  const fileUrl = base ? `${base.replace(/\/+$/, '')}/${key}` : `s3://${bucket}/${key}`;
  return {
    fileUrl,
    storageProvider: currentStorageProvider(),
    storageKey: key,
    shouldDeleteLocal: true,
  };
}

/** Upload EduOTT / subject content (video, audio, PDF) to Cloudflare R2 when configured. */
export async function uploadContentFileToConfiguredStorage({
  localPath,
  originalName,
  mimeType,
  folder = 'content',
}) {
  const ext = path.extname(originalName || localPath || '').toLowerCase() || '';
  const safeFolder = String(folder || 'content').replace(/[^a-z0-9-_]/gi, '');
  const key = `${safeFolder}/${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;

  if (isCloudStorageEnabled()) {
    return uploadFileStreamToS3({
      localPath,
      key,
      mimeType,
    });
  }

  const subPath =
    safeFolder === 'content'
      ? `content/${path.basename(localPath)}`
      : `${safeFolder}/${path.basename(localPath)}`;
  const fileUrl = `/uploads/${subPath}`;

  if (safeFolder === 'content') {
    const { isVideoMimeType, mirrorOttVideoToRemote } = await import('./ottVideoStorage.js');
    if (isVideoMimeType(mimeType)) {
      void mirrorOttVideoToRemote(localPath, fileUrl);
    }
  }

  return {
    fileUrl,
    storageProvider: 'local',
    storageKey: '',
    shouldDeleteLocal: false,
  };
}

export async function uploadPdfToConfiguredStorage({
  localPath,
  originalName,
  mimeType,
}) {
  const fileBuffer = await fs.readFile(localPath);
  const ext = path.extname(originalName || '').toLowerCase() || '.pdf';
  const key = `pdf-knowledge/${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;

  if (isCloudStorageEnabled()) {
    const uploaded = await uploadBufferToS3({
      buffer: fileBuffer,
      key,
      mimeType: mimeType || 'application/pdf',
    });
    return {
      fileName: path.basename(key),
      ...uploaded,
    };
  }

  return {
    fileName: path.basename(localPath),
    fileUrl: `/uploads/pdf-knowledge/${path.basename(localPath)}`,
    storageProvider: 'local',
    storageKey: '',
    shouldDeleteLocal: false,
  };
}

export async function deleteFromConfiguredStorage({ storageKey, fileUrl, storageProvider }) {
  const provider = String(storageProvider || currentStorageProvider()).toLowerCase();
  if ((provider === 's3' || provider === 'spaces') && storageKey) {
    const client = buildS3Client();
    const bucket = getBucket();
    await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: storageKey }));
    return;
  }

  if (fileUrl && fileUrl.startsWith('/uploads/')) {
    const localPath = path.resolve(process.cwd(), fileUrl.replace(/^\//, ''));
    await fs.rm(localPath, { force: true });
  }
}

async function streamToBuffer(stream) {
  const chunks = [];
  // eslint-disable-next-line no-restricted-syntax
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks);
}

/** Upload OTT video bytes to Spaces/S3 for offline download (Bunny CDN origin). */
export async function uploadOttVideoBufferToSpaces({ buffer, originalName, mimeType }) {
  const ext = path.extname(originalName || '').toLowerCase() || '.mp4';
  const key = `content/${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`;
  return uploadBufferToS3({
    buffer,
    key,
    mimeType: mimeType || 'video/mp4',
  });
}

export async function getPdfBufferFromStorage({ storageProvider, storageKey, fileUrl }) {
  const provider = String(storageProvider || currentStorageProvider()).toLowerCase();
  if ((provider === 's3' || provider === 'spaces') && storageKey) {
    const client = buildS3Client();
    const bucket = getBucket();
    const resp = await client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }));
    return streamToBuffer(resp.Body);
  }
  const localPath = path.resolve(process.cwd(), String(fileUrl || '').replace(/^\//, ''));
  return fs.readFile(localPath);
}

