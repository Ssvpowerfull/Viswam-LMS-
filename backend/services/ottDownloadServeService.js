import fs from 'fs';
import http from 'http';
import https from 'https';
import mongoose from 'mongoose';
import Content from '../models/Content.js';
import { mapContentMediaUrls } from '../utils/mediaUrl.js';
import { localPathFromFileUrl } from '../utils/contentFileSize.js';
import { contentRangeHeader, parseByteRange, streamLocalFileWithRange } from '../utils/httpRange.js';
import { resolveOttVideoPublicUrl } from './ottVideoStorage.js';
import { mapUrlToBunnyCdnDownload } from './bunnyOttService.js';
import { assertOttServeAllowed, getOttRestrictionsForTeacher, teacherCanAccessOttContent } from './ottDownloadService.js';
import { trackOttTransfer } from './ottTransferLedger.js';
import {
  getOttRestrictionsForAdmin,
  assertAdminCanUseOtt,
} from './ottRestrictionService.js';
import {
  getOttRestrictionsForStudent,
  studentCanAccessOttContent,
  buildStudentOttContext,
} from '../utils/studentOttAccess.js';
import User from '../models/User.js';
import { normalizeProductCode } from '../constants/products.js';
import { resolveProductCodesForAdmin } from './productLicenseService.js';

function safeFilename(title, fallback = 'video.mp4') {
  const base = String(title || fallback).trim() || fallback;
  return base.replace(/[^\w\s.-]/g, '_').slice(0, 120);
}

function mimeForPath(filePath) {
  const ext = String(filePath || '').toLowerCase();
  if (ext.endsWith('.webm')) return 'video/webm';
  if (ext.endsWith('.mov')) return 'video/quicktime';
  if (ext.endsWith('.m4v')) return 'video/x-m4v';
  return 'video/mp4';
}

function resolveOttOriginDownloadUrls(content, mapped) {
  const seen = new Set();
  const out = [];

  const push = (raw) => {
    const url = String(raw || '').trim();
    if (!url || seen.has(url)) return;
    seen.add(url);
    out.push(url);
  };

  // Prefer origin / API server paths before CDN mirrors.
  push(resolveOttVideoPublicUrl(content?.downloadUrl));
  push(resolveOttVideoPublicUrl(content?.fileUrl));
  push(String(content?.downloadUrl || '').trim());
  push(String(content?.fileUrl || '').trim());
  push(String(mapped?.fileUrl || '').trim());
  push(String(mapped?.downloadUrl || '').trim());

  for (const origin of [...out]) {
    push(mapUrlToBunnyCdnDownload(origin));
  }

  return out;
}

const DOWNLOAD_NOT_AVAILABLE = 'Download not available for this video';

function bunny720Mp4Url(playback) {
  const candidates = [
    ...(Array.isArray(playback?.mp4Urls) ? playback.mp4Urls : []),
    playback?.mp4Url,
  ];
  for (const raw of candidates) {
    const url = String(raw || '').trim();
    if (/\/play_720p\.mp4/i.test(url)) return url;
  }
  return '';
}

async function tryStreamFromBunnyStream(content, res) {
  const streamVideoId = String(content?.streamVideoId || '').trim();
  if (!streamVideoId) {
    console.warn('[OTT_SERVE] no streamVideoId for', content?._id?.toString?.() || content?._id);
    return false;
  }

  const { generateStreamPlaybackUrl } = await import('./bunnyOttService.js');
  let playback;
  try {
    playback = await generateStreamPlaybackUrl(streamVideoId);
  } catch (err) {
    console.warn('[OTT_SERVE] stream playback resolve failed', streamVideoId, err?.message || err);
    return false;
  }

  if (!playback.streamCdnHostname) {
    console.warn(
      '[OTT_SERVE] Bunny Stream CDN hostname missing — set BUNNY_STREAM_CDN_HOSTNAME (vz-*.b-cdn.net)',
    );
    return false;
  }

  const remoteUrl = bunny720Mp4Url(playback);
  if (!remoteUrl) {
    console.warn('[OTT_SERVE] no 720p MP4 for', streamVideoId, 'cdn', playback.streamCdnHostname);
    return false;
  }

  try {
    await pipeRemoteDownload(remoteUrl, res, {
      Referer: 'https://iframe.mediadelivery.net/',
    });
    console.log('[OTT_SERVE] streamed 720p from Bunny Stream', streamVideoId);
    return true;
  } catch (err) {
    console.warn(
      '[OTT_SERVE] Bunny Stream 720p failed',
      remoteUrl.split('?')[0],
      err?.status || err?.message || err,
    );
    // Headers/body already started — retrying would crash with ERR_HTTP_HEADERS_SENT.
    if (res.headersSent || err?.committed) throw err;
  }
  return false;
}

/** The `Range` the client asked for, if any (Express exposes the request as `res.req`). */
function clientRangeHeader(res) {
  return String(res?.req?.headers?.range || '').trim();
}

function pipeRemoteDownload(url, res, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    let target;
    try {
      target = new URL(url);
    } catch (err) {
      reject(err);
      return;
    }

    const rangeHeader = clientRangeHeader(res);
    const lib = target.protocol === 'https:' ? https : http;
    const req = lib.get(
      target.href,
      {
        timeout: 600000,
        headers: {
          ...(extraHeaders || {}),
          ...(rangeHeader ? { Range: rangeHeader } : {}),
        },
      },
      (upstream) => {
        if (
          upstream.statusCode >= 300 &&
          upstream.statusCode < 400 &&
          upstream.headers.location
        ) {
          upstream.resume();
          pipeRemoteDownload(upstream.headers.location, res, extraHeaders).then(resolve).catch(reject);
          return;
        }
        if (upstream.statusCode !== 200 && upstream.statusCode !== 206) {
          upstream.resume();
          reject(Object.assign(new Error(`HTTP ${upstream.statusCode}`), { status: upstream.statusCode }));
          return;
        }

        if (res.headersSent || res.writableEnded) {
          upstream.destroy();
          reject(Object.assign(new Error('Response already started'), { committed: true }));
          return;
        }

        // When the client asked for a range the response MUST be a 206 slice. An
        // upstream that ignores Range would otherwise hand the client a full body
        // that expo-file-system appends onto its partial file -> corrupted MP4.
        const upstreamIgnoredRange = Boolean(rangeHeader) && upstream.statusCode !== 206;
        let skipBytes = 0;

        try {
          const contentType = upstream.headers['content-type'] || 'video/mp4';
          res.setHeader('Content-Type', contentType);
          res.setHeader('Accept-Ranges', 'bytes');

          if (upstreamIgnoredRange) {
            const total = Number(upstream.headers['content-length']) || 0;
            const wanted = parseByteRange(rangeHeader, total);
            if (!total || !wanted || wanted.unsatisfiable) {
              // Cannot slice safely - fail over to the next candidate rather than
              // sending a full body in answer to a range request.
              upstream.destroy();
              reject(
                Object.assign(new Error('Upstream does not support range requests'), {
                  status: 502,
                }),
              );
              return;
            }
            skipBytes = wanted.start;
            res.setHeader('Content-Length', wanted.end - wanted.start + 1);
            res.setHeader('Content-Range', contentRangeHeader(wanted.start, wanted.end, total));
            res.statusCode = 206;
          } else {
            if (upstream.headers['content-length']) {
              res.setHeader('Content-Length', upstream.headers['content-length']);
            }
            if (upstream.headers['content-range']) {
              res.setHeader('Content-Range', upstream.headers['content-range']);
            }
            res.statusCode = upstream.statusCode === 206 ? 206 : 200;
          }
        } catch (err) {
          upstream.destroy();
          reject(Object.assign(err, { committed: true }));
          return;
        }

        if (skipBytes > 0) {
          let dropped = 0;
          upstream.on('data', (chunk) => {
            if (dropped >= skipBytes) {
              if (!res.write(chunk)) upstream.pause();
              return;
            }
            const remaining = skipBytes - dropped;
            dropped += chunk.length;
            if (chunk.length > remaining) {
              if (!res.write(chunk.subarray(remaining))) upstream.pause();
            }
          });
          res.on('drain', () => upstream.resume());
          upstream.on('end', () => {
            res.end();
            resolve();
          });
        } else {
          upstream.pipe(res);
          upstream.on('end', resolve);
        }
        upstream.on('error', (err) => {
          reject(Object.assign(err, { committed: true }));
        });
        res.on('error', (err) => {
          upstream.destroy();
          reject(Object.assign(err, { committed: true }));
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Upstream timeout'));
    });
  });
}

async function loadOttContent(contentId) {
  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    throw Object.assign(new Error('Invalid content id'), { status: 400 });
  }
  const content = await Content.findOne({
    _id: contentId,
    contentChannel: 'ott',
    isActive: { $ne: false },
  }).lean();
  if (!content) {
    throw Object.assign(new Error('Video not found'), { status: 404 });
  }
  return mapContentMediaUrls(content);
}

async function assertTeacherServeAccess(teacherId, contentId) {
  const allowed = await teacherCanAccessOttContent(teacherId, contentId);
  if (!allowed) {
    throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
  }
  await assertOttServeAllowed(teacherId, contentId, await getOttRestrictionsForTeacher(teacherId));
}

async function assertAdminServeAccess(adminId, contentId, mapped) {
  const admin = await User.findById(adminId).select('role').lean();
  if (!admin || admin.role !== 'admin') {
    throw Object.assign(new Error('Admin only'), { status: 403 });
  }

  const productCodes = new Set(await resolveProductCodesForAdmin(adminId));
  if (!productCodes.size) {
    throw Object.assign(new Error('No products assigned to this school.'), { status: 403 });
  }

  await assertAdminCanUseOtt(adminId, 'download');

  const restrictions = await getOttRestrictionsForAdmin(adminId);
  const { matchesSchoolContentAccess } = await import('../utils/studentOttAccess.js');
  if (!matchesSchoolContentAccess(mapped, restrictions)) {
    throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
  }

  const contentProduct = normalizeProductCode(mapped.productCode);
  if (contentProduct && !productCodes.has(contentProduct)) {
    throw Object.assign(new Error('Video not available for your school products'), { status: 403 });
  }
  await assertOttServeAllowed(adminId, contentId, restrictions);
}

async function assertStudentServeAccess(userId, content, mapped) {
  const student = await User.findById(userId).populate('assignedAdmin', 'schoolId board');
  if (!student || student.role !== 'student') {
    throw Object.assign(new Error('Student only'), { status: 403 });
  }

  const { resolveStudentClassDoc } = await import('../utils/studentClassSubjects.js');
  const { resolveStudentSubjectIdsForLibrary, resolveStudentContentBoard } = await import(
    '../utils/studentLibraryContents.js'
  );
  const { resolveSubjectContentIdsMany } = await import('../utils/resolveSubjectContentIds.js');

  const studentClassDoc = await resolveStudentClassDoc(student);
  const librarySubjectIds = await resolveStudentSubjectIdsForLibrary(student, studentClassDoc);
  const boardUpper = resolveStudentContentBoard(student, student?.assignedAdmin?.board);
  const contentSubjectIds = librarySubjectIds.length
    ? await resolveSubjectContentIdsMany(librarySubjectIds, { board: boardUpper })
    : [];

  const restrictions = await getOttRestrictionsForStudent(student);
  const ottCtx = await buildStudentOttContext(
    student,
    studentClassDoc,
    librarySubjectIds,
    contentSubjectIds,
  );
  if (!studentCanAccessOttContent(content, ottCtx, restrictions)) {
    throw Object.assign(new Error('You do not have access to this video'), { status: 403 });
  }
  await assertOttServeAllowed(userId, content._id, restrictions);
}

async function streamMappedContent(content, mapped, res) {
  const streamVideoId = String(content?.streamVideoId || '').trim();
  if (streamVideoId) {
    if (await tryStreamFromBunnyStream(content, res)) return;
    throw Object.assign(new Error(DOWNLOAD_NOT_AVAILABLE), {
      status: 404,
      code: 'DOWNLOAD_NOT_AVAILABLE',
    });
  }

  const candidates = resolveOttOriginDownloadUrls(content, mapped);
  const localCandidates = [
    localPathFromFileUrl(content?.fileUrl),
    localPathFromFileUrl(content?.downloadUrl),
    localPathFromFileUrl(mapped?.fileUrl),
    localPathFromFileUrl(mapped?.downloadUrl),
    ...candidates.map((url) => localPathFromFileUrl(url)),
  ].filter(Boolean);

  for (const localPath of localCandidates) {
    if (!localPath || !fs.existsSync(localPath)) continue;
    const stat = fs.statSync(localPath);
    if (!stat.size) continue;
    await streamLocalFileWithRange(res.req, res, localPath, {
      contentType: mimeForPath(localPath),
      size: stat.size,
    });
    return;
  }

  let lastStatus = 404;
  for (const remoteUrl of candidates) {
    if (!remoteUrl.startsWith('http://') && !remoteUrl.startsWith('https://')) continue;
    try {
      await pipeRemoteDownload(remoteUrl, res);
      return;
    } catch (err) {
      lastStatus = err?.status || 502;
      if (res.headersSent || err?.committed) throw err;
    }
  }

  throw Object.assign(
    new Error(
      'Video file is missing on the server. Re-upload it in Super Admin → Viswam OTT Studio.',
    ),
    { status: lastStatus, code: 'FILE_NOT_FOUND' },
  );
}

export async function serveTeacherOttDownload(teacherId, contentId, res) {
  await assertTeacherServeAccess(teacherId, contentId);
  const content = await Content.findOne({
    _id: contentId,
    contentChannel: 'ott',
    isActive: { $ne: false },
  }).lean();
  if (!content) throw Object.assign(new Error('Video not found'), { status: 404 });
  const mapped = mapContentMediaUrls(content);
  const filename = safeFilename(mapped?.title || content?.title);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.mp4"`);
  trackOttTransfer(res, { userId: teacherId, contentId });
  await streamMappedContent(content, mapped, res);
}

export async function serveAdminOttDownload(adminId, contentId, res) {
  const content = await Content.findById(contentId).lean();
  if (!content) throw Object.assign(new Error('Video not found'), { status: 404 });
  const mapped = mapContentMediaUrls(content);
  await assertAdminServeAccess(adminId, contentId, mapped);
  const filename = safeFilename(mapped.title);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.mp4"`);
  trackOttTransfer(res, { userId: adminId, contentId });
  await streamMappedContent(content, mapped, res);
}

export async function serveStudentOttDownload(userId, contentId, res) {
  // Match requestDownload: subject-based student assignments need the name,
  // class and product here too, not just an unpopulated subject ObjectId.
  const content = await Content.findById(contentId)
    .populate('subject', 'name classNumber productCode')
    .lean();
  if (!content) throw Object.assign(new Error('Video not found'), { status: 404 });
  const mapped = mapContentMediaUrls(content);
  await assertStudentServeAccess(userId, content, mapped);
  const filename = safeFilename(mapped.title);
  res.setHeader('Content-Disposition', `attachment; filename="${filename}.mp4"`);
  trackOttTransfer(res, { userId: userId, contentId });
  await streamMappedContent(content, mapped, res);
}
