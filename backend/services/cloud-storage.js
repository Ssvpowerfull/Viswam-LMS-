import fs from 'fs/promises';
import { createReadStream } from 'fs';
import path from 'path';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';

const STORAGE_PROVIDER = String(process.env.CLOUD_STORAGE_PROVIDER || 'local').toLowerCase();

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

export function isCloudStorageEnabled() {
  return STORAGE_PROVIDER === 's3' || STORAGE_PROVIDER === 'spaces';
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
    storageProvider: STORAGE_PROVIDER,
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
    storageProvider: STORAGE_PROVIDER,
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
  const provider = String(storageProvider || STORAGE_PROVIDER).toLowerCase();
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
  const provider = String(storageProvider || STORAGE_PROVIDER).toLowerCase();
  if ((provider === 's3' || provider === 'spaces') && storageKey) {
    const client = buildS3Client();
    const bucket = getBucket();
    const resp = await client.send(new GetObjectCommand({ Bucket: bucket, Key: storageKey }));
    return streamToBuffer(resp.Body);
  }
  const localPath = path.resolve(process.cwd(), String(fileUrl || '').replace(/^\//, ''));
  return fs.readFile(localPath);
}

