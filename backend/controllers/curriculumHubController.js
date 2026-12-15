import mongoose from 'mongoose';
import Content from '../models/Content.js';
import { purgeOttContentMedia } from '../services/ottContentPurge.js';
import Subject from '../models/Subject.js';
import School from '../models/School.js';
import User from '../models/User.js';
import { normalizeProductCode, productCodeToLegacyBoard } from '../constants/products.js';
import { getOttPlanPreset } from '../constants/ottPlans.js';
import {
  mergeOttRestrictions,
  resolveSchoolForAdminId,
} from '../services/ottRestrictionService.js';
import { DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB } from '../constants/ottDefaults.js';
import {
  getQuotaStatusForSchool,
  resetSchoolOttQuotaForMonth,
  validateOttQuotaLimits,
  validateStudentDownloadQuotas,
} from '../services/ottDownloadService.js';
import {
  attachOttPublishState,
  normalizePublishScheduleInput,
} from '../utils/ottPublishSchedule.js';
import { productCodesMatchCatalog } from '../utils/productCatalogMatch.js';
import { invalidateAdminLearningPathContentCache } from '../utils/adminLearningPathContent.js';

function isYoutubeUrl(url) {
  const u = String(url || '').toLowerCase();
  return u.includes('youtube.com') || u.includes('youtu.be');
}

function isUploadUrl(url) {
  const u = String(url || '');
  return u.startsWith('/uploads/') || u.includes('/uploads/');
}

function isPathFolderAssignmentBody(body) {
  const keys = Object.keys(body || {}).filter((key) => body[key] !== undefined);
  const allowed = new Set(['pathTopicFolderId', 'catalogOrder', 'productCode', 'topic']);
  return keys.length > 0 && keys.every((key) => allowed.has(key));
}

function invalidateAdminLearningPathCacheForRequest(req) {
  const role = String(req.user?.role || '').toLowerCase();
  const adminId = req.adminId || req.userId;
  if (role === 'admin' && adminId) {
    invalidateAdminLearningPathContentCache(adminId);
    return;
  }
  // Super-admin edits can affect many schools; clear all admin cache entries.
  invalidateAdminLearningPathContentCache();
}

export async function listChannelContentHandler(req, res) {
  try {
    const channel = req.query.channel || 'learning_path';
    if (!['learning_path', 'ott', 'curriculum'].includes(channel)) {
      return res.status(400).json({ success: false, message: 'Invalid channel' });
    }
    const q = { contentChannel: channel, isActive: { $ne: false } };
    if (req.query.productCode) q.productCode = normalizeProductCode(req.query.productCode);
    let rows = await Content.find(q)
      .select(
        '_id title type fileUrl downloadUrl fileUrls streamVideoId thumbnailUrl subtitleUrl subtitleLanguage classNumber productCode subject contentChannel catalogOrder createdAt maxStreamQuality chapter publishSchedule topic pathTopicFolderId abacusCategory abacusLevel',
      )
      .populate('subject', 'name classNumber productCode isActive')
      .sort({ catalogOrder: 1, createdAt: 1 })
      .lean();
    const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
    rows = rows.map((row) => {
      const mapped = mapContentMediaUrls(row);
      if (!mapped.productCode && mapped.subject && typeof mapped.subject === 'object') {
        const fromSubject = String(mapped.subject.productCode || '').trim();
        if (fromSubject) mapped.productCode = fromSubject;
      }
      return mapped;
    });
    // Content Studio only browses active subjects — hide orphaned curriculum from Paths import.
    if (channel === 'curriculum') {
      rows = rows.filter((row) => {
        const sub = row.subject;
        if (!sub || typeof sub !== 'object') return false;
        return sub.isActive !== false;
      });
    }
    if (channel === 'ott') {
      const { enrichContentsWithFileSize } = await import('../utils/contentFileSize.js');
      rows = await enrichContentsWithFileSize(rows, { persist: false, probeRemote: false });
      rows = attachOttPublishState(rows);
      const { compareVideosByChapter } = await import('../utils/catalogOrder.js');
      rows.sort(compareVideosByChapter);
    }
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list content' });
  }
}

/** School admin: assigned learning-path videos (per class + subject) or OTT for licensed products. */
export async function listAdminChannelContentHandler(req, res) {
  try {
    const channel = req.query.channel || 'learning_path';
    if (!['learning_path', 'ott'].includes(channel)) {
      return res.status(400).json({ success: false, message: 'Invalid channel' });
    }

    const adminId = req.adminId || req.userId;
    if (!adminId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    if (channel === 'learning_path') {
      const { loadAdminAssignedLearningPathContents } = await import(
        '../utils/adminLearningPathContent.js'
      );
      let rows = await loadAdminAssignedLearningPathContents(adminId);
      if (req.query.productCode) {
        const code = normalizeProductCode(req.query.productCode);
        rows = rows.filter((r) => normalizeProductCode(r.productCode) === code);
      }
      const { enrichContentsWithFileSize } = await import('../utils/contentFileSize.js');
      rows = await enrichContentsWithFileSize(rows, { persist: false, probeRemote: false });
      return res.json({ success: true, data: rows });
    }

    const admin = await User.findById(adminId).select('_id').lean();
    if (!admin) {
      return res.status(404).json({ success: false, message: 'Admin not found' });
    }

    const { resolveProductCodesForAdmin } = await import('../services/productLicenseService.js');
    const { getOttRestrictionsForAdmin } = await import('../services/ottRestrictionService.js');
    const [productCodesList, restrictions] = await Promise.all([
      resolveProductCodesForAdmin(adminId),
      getOttRestrictionsForAdmin(adminId),
    ]);
    const productCodes = new Set(productCodesList);

    if (productCodes.size === 0) {
      return res.json({
        success: true,
        data: [],
        message: 'No products assigned to this school. Contact Super Admin.',
      });
    }

    if (restrictions.status === 'suspended' || restrictions.suspended) {
      return res.status(403).json({
        success: false,
        message: 'School access is suspended. Contact your platform administrator.',
      });
    }

    const q = { contentChannel: 'ott', isActive: { $ne: false } };
    if (req.query.productCode) {
      const code = normalizeProductCode(req.query.productCode);
      if (!productCodes.has(code)) {
        return res.json({ success: true, data: [] });
      }
      q.productCode = code;
    } else {
      q.productCode = { $in: [...productCodes] };
    }

    let rows = await Content.find(q)
      .populate('subject', 'name classNumber productCode')
      .sort({ catalogOrder: 1, createdAt: 1 })
      .lean();

    const { enrichContentsWithFileSize } = await import('../utils/contentFileSize.js');
    const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
    rows = await enrichContentsWithFileSize(rows, { persist: false, probeRemote: false });
    rows = rows.map((row) => mapContentMediaUrls(row));
    const { matchesSchoolContentAccess } = await import('../utils/studentOttAccess.js');
    rows = rows
      .filter((row) => matchesSchoolContentAccess(row, restrictions))
      .map((row) => ({
        ...row,
        subjectName: row.subject?.name || row.subjectName || '',
        classNumber: row.classNumber || row.subject?.classNumber || '',
        productCode: row.productCode || row.subject?.productCode || '',
      }));
    rows = attachOttPublishState(rows);
    const { compareVideosByChapter } = await import('../utils/catalogOrder.js');
    rows.sort(compareVideosByChapter);
    const { attachStreamViewStatsToCatalog } = await import('../services/ottUsageService.js');
    const { getOttDeliverySettings } = await import('../services/ottStreamService.js');
    const delivery = getOttDeliverySettings(restrictions);
    rows = await attachStreamViewStatsToCatalog(adminId, rows, delivery.maxVideoViews);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list content' });
  }
}

export async function createChannelContentHandler(req, res) {
  try {
    const channel = req.body.contentChannel || req.body.channel;
    if (!['learning_path', 'ott'].includes(channel)) {
      return res.status(400).json({ success: false, message: 'Invalid channel' });
    }

    const { normalizeStoredUploadPath } = await import('../utils/mediaUrl.js');
    const fileUrl = normalizeStoredUploadPath(req.body.fileUrl);
    if (!fileUrl) {
      return res.status(400).json({ success: false, message: 'URL or upload path is required' });
    }

    if (channel === 'learning_path' && !isYoutubeUrl(fileUrl)) {
      return res.status(400).json({
        success: false,
        message: 'Learning paths only allow YouTube links (youtube.com or youtu.be).',
      });
    }

    if (channel === 'ott') {
      if (isYoutubeUrl(fileUrl)) {
        return res.status(400).json({
          success: false,
          message: 'Viswam OTT requires uploaded video files — YouTube links belong under Learning Paths.',
        });
      }
      if (!isUploadUrl(fileUrl) && !fileUrl.startsWith('http')) {
        return res.status(400).json({
          success: false,
          message: 'Upload the video file first, then save with the server file path.',
        });
      }
    }

    const productCode = normalizeProductCode(req.body.productCode);
    const classNumber = String(req.body.classNumber || '').trim();
    const pathTopicFolderId = String(req.body.pathTopicFolderId || '').trim();
    let subjectId = req.body.subjectId;

    if (channel === 'ott' && !classNumber && !pathTopicFolderId) {
      return res.status(400).json({
        success: false,
        message: 'Class is required for OTT videos so only students in that class can view them.',
      });
    }

    let pathTopicFolder = null;
    if (pathTopicFolderId) {
      if (!mongoose.Types.ObjectId.isValid(pathTopicFolderId)) {
        return res.status(400).json({ success: false, message: 'Invalid path topic folder' });
      }
      const { getPathTopicFolderById } = await import('../services/pathTopicFolderService.js');
      pathTopicFolder = await getPathTopicFolderById(pathTopicFolderId);
      if (!pathTopicFolder) {
        return res.status(404).json({ success: false, message: 'Path topic folder not found' });
      }
      if (
        productCode &&
        !productCodesMatchCatalog(productCode, pathTopicFolder.productCode, pathTopicFolder.name)
      ) {
        return res.status(400).json({
          success: false,
          message: 'Folder does not belong to the selected product.',
        });
      }
    }

    let subject = null;
    if (mongoose.Types.ObjectId.isValid(subjectId)) {
      subject = await Subject.findById(subjectId);
    }
    if (!subject && pathTopicFolder) {
      const { resolvePathsPlaceholderSubject } = await import('../services/pathTopicFolderService.js');
      subject = await resolvePathsPlaceholderSubject(productCode || pathTopicFolder.productCode);
      subjectId = subject._id;
    }
    if (!subject) {
      return res.status(400).json({ success: false, message: 'Valid subject is required' });
    }

    if (channel === 'ott' && classNumber && subject.classNumber) {
      const { normalizeClassNumberLabel } = await import('../utils/studentClassContent.js');
      const picked = normalizeClassNumberLabel(classNumber);
      const subjectClass = normalizeClassNumberLabel(subject.classNumber);
      if (picked && subjectClass && picked !== subjectClass) {
        return res.status(400).json({
          success: false,
          message: 'Subject does not belong to the selected class. Pick a subject for that class.',
        });
      }
    }

    const chapter =
      req.body.chapter !== undefined || req.body.chapterName !== undefined
        ? String(req.body.chapter ?? req.body.chapterName ?? '').trim()
        : '';
    const abacusCategory = String(req.body.abacusCategory || '').trim().slice(0, 120);
    const abacusLevel = String(req.body.abacusLevel || '').trim().slice(0, 80);

    // OTT upload with a Chapter name but no folder: file it in that chapter's Paths folder so students see it.
    if (channel === 'ott' && !pathTopicFolder && chapter && !abacusCategory) {
      const { findOrCreateFolderForChapter } = await import('../services/pathTopicFolderService.js');
      pathTopicFolder = await findOrCreateFolderForChapter(productCode || subject.productCode, chapter);
    }

    const fileSize = Math.max(0, Number(req.body.size) || Number(req.body.fileSizeBytes) || 0);
    const { resolveCatalogOrderForCreate } = await import('../utils/catalogOrder.js');
    const catalogOrder = await resolveCatalogOrderForCreate({
      subjectId: subject._id,
      classNumber: classNumber || subject.classNumber || '',
      contentChannel: channel,
      productCode: productCode || subject.productCode || pathTopicFolder?.productCode || '',
      pathTopicFolderId: pathTopicFolder?._id,
      replacesContentId: req.body.replacesContentId,
    });
    let publishSchedule = { mode: 'immediate' };
    if (channel === 'ott' && req.body.publishSchedule !== undefined) {
      publishSchedule = normalizePublishScheduleInput(req.body.publishSchedule);
    }

    const doc = await Content.create({
      title: req.body.title?.trim() || 'Untitled',
      description: req.body.description?.trim() || '',
      chapter,
      topic: pathTopicFolder?.name || String(req.body.topic || '').trim() || undefined,
      pathTopicFolderId: pathTopicFolder?._id,
      type: 'Video',
      contentChannel: channel,
      board: subject.board || productCodeToLegacyBoard(productCode || pathTopicFolder?.productCode),
      productCode: productCode || subject.productCode || pathTopicFolder?.productCode || '',
      subject: subject._id,
      classNumber: classNumber || subject.classNumber || '',
      abacusCategory,
      abacusLevel,
      catalogOrder,
      date: req.body.date ? new Date(req.body.date) : new Date(),
      fileUrl,
      thumbnailUrl: req.body.thumbnailUrl || '',
      subtitleUrl: normalizeStoredUploadPath(req.body.subtitleUrl) || undefined,
      subtitleLanguage: String(req.body.subtitleLanguage || 'en').trim().slice(0, 12) || 'en',
      duration: Number(req.body.duration) || 0,
      size: fileSize,
      fileSizeBytes: fileSize,
      maxStreamQuality: req.body.maxStreamQuality || '720p',
      streamable: channel === 'ott',
      downloadable: channel === 'ott',
      deliveryMode: channel === 'ott' ? 'hybrid' : undefined,
      createdBy: 'super-admin',
      isActive: true,
      publishSchedule: channel === 'ott' ? publishSchedule : undefined,
    });

    // System push on the phone (Expo) for students/teachers/admins who can see this content.
    void import('../services/pushNotificationService.js')
      .then(({ notifyNewProgramContent }) => notifyNewProgramContent(doc))
      .catch((pushErr) => console.error('[PUSH] create notify failed:', pushErr));

    let provision = null;
    if (channel === 'ott') {
      provision = {
        status: 'processing',
        warnings: ['Cloud streaming setup is running in the background. Video is saved to catalog.'],
      };
      void (async () => {
        try {
          const { provisionOttVideoAssets, applyOttProvisionToContent } = await import(
            '../services/ottVideoProvisionService.js'
          );
          const fresh = await Content.findById(doc._id);
          if (!fresh) return;
          const result = await provisionOttVideoAssets({
            fileUrl: fresh.fileUrl,
            title: fresh.title,
            fileSizeBytes: fileSize,
          });
          await applyOttProvisionToContent(fresh, result);
          console.log('[OTT_PROVISION] create', String(doc._id), {
            streamVideoId: result.streamVideoId || null,
            downloadUrl: result.downloadUrl ? 'set' : null,
            warnings: result.warnings,
          });
        } catch (provisionErr) {
          console.error('[OTT_PROVISION] create failed:', provisionErr);
        }
      })();
    }

    const responseDoc = doc.toObject ? doc.toObject() : doc;
    const responseData =
      channel === 'ott' ? attachOttPublishState([responseDoc])[0] : responseDoc;
    invalidateAdminLearningPathCacheForRequest(req);

    res.status(201).json({
      success: true,
      data: responseData,
      provision: provision
        ? {
            status: provision.status,
            downloadUrl: provision.downloadUrl || '',
            streamVideoId: provision.streamVideoId || '',
            warnings: provision.warnings || [],
          }
        : undefined,
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to create content' });
  }
}

export async function updateChannelContentHandler(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid id' });
    }

    const doc = await Content.findById(id);
    if (!doc || doc.isActive === false) {
      return res.status(404).json({ success: false, message: 'Not found' });
    }

    const channel = doc.contentChannel;
    if (channel === 'curriculum') {
      if (!isPathFolderAssignmentBody(req.body)) {
        return res.status(400).json({
          success: false,
          message: 'Edit curriculum PDFs in Content Studio. This endpoint only assigns them to path folders.',
        });
      }
    } else if (!['learning_path', 'ott'].includes(channel)) {
      return res.status(400).json({ success: false, message: 'Cannot edit this content type' });
    }

    if (channel !== 'curriculum' && req.body.title !== undefined) {
      const title = String(req.body.title || '').trim();
      if (title) doc.title = title;
    }

    if (channel !== 'curriculum' && req.body.fileUrl !== undefined) {
      const fileUrl = String(req.body.fileUrl || '').trim();
      if (!fileUrl) {
        return res.status(400).json({ success: false, message: 'URL is required' });
      }
      if (channel === 'learning_path' && !isYoutubeUrl(fileUrl)) {
        return res.status(400).json({
          success: false,
          message: 'Learning paths only allow YouTube links (youtube.com or youtu.be).',
        });
      }
      if (channel === 'ott' && isYoutubeUrl(fileUrl)) {
        return res.status(400).json({
          success: false,
          message: 'Viswam OTT requires uploaded video files, not YouTube links.',
        });
      }
      doc.fileUrl = fileUrl;
    }

    if (channel !== 'curriculum' && req.body.subjectId && mongoose.Types.ObjectId.isValid(req.body.subjectId)) {
      const subject = await Subject.findById(req.body.subjectId);
      if (!subject) {
        return res.status(404).json({ success: false, message: 'Subject not found' });
      }
      doc.subject = subject._id;
      doc.board = subject.board || doc.board;
      doc.productCode =
        normalizeProductCode(req.body.productCode || subject.productCode || doc.productCode) ||
        doc.productCode;
      const classNumber = String(req.body.classNumber || subject.classNumber || '').trim();
      if (classNumber) doc.classNumber = classNumber;
    } else if (channel !== 'curriculum' && req.body.classNumber !== undefined) {
      doc.classNumber = String(req.body.classNumber || '').trim();
    }

    if (channel !== 'curriculum' && req.body.description !== undefined) {
      doc.description = String(req.body.description || '').trim();
    }

    // Subtitle sidecar: send "" / null to remove, a URL to set or replace.
    if (req.body.subtitleUrl !== undefined) {
      const subtitleUrl = normalizeStoredUploadPath(req.body.subtitleUrl);
      doc.subtitleUrl = subtitleUrl || undefined;
    }
    if (req.body.subtitleLanguage !== undefined) {
      doc.subtitleLanguage = String(req.body.subtitleLanguage || 'en').trim().slice(0, 12) || 'en';
    }

    if (channel !== 'curriculum' && (req.body.chapter !== undefined || req.body.chapterName !== undefined)) {
      doc.chapter = String(req.body.chapter ?? req.body.chapterName ?? '').trim();
      // Same rule as upload: an OTT video with no folder yet follows its chapter name into Paths.
      if (channel === 'ott' && doc.chapter && !doc.pathTopicFolderId && !doc.abacusCategory && req.body.pathTopicFolderId === undefined) {
        const { findOrCreateFolderForChapter } = await import('../services/pathTopicFolderService.js');
        const folder = await findOrCreateFolderForChapter(doc.productCode, doc.chapter);
        if (folder) {
          doc.pathTopicFolderId = folder._id;
          doc.topic = folder.name;
        }
      }
    }

    if (req.body.topic !== undefined) {
      doc.topic = String(req.body.topic || '').trim();
    }

    if (req.body.pathTopicFolderId !== undefined) {
      const folderId = String(req.body.pathTopicFolderId || '').trim();
      if (!folderId) {
        doc.pathTopicFolderId = undefined;
        doc.topic = '';
      } else if (!mongoose.Types.ObjectId.isValid(folderId)) {
        return res.status(400).json({ success: false, message: 'Invalid path topic folder' });
      } else {
        const { getPathTopicFolderById } = await import('../services/pathTopicFolderService.js');
        const folder = await getPathTopicFolderById(folderId);
        if (!folder) {
          return res.status(404).json({ success: false, message: 'Path topic folder not found' });
        }
        const rowProduct = normalizeProductCode(doc.productCode || req.body.productCode);
        if (
          rowProduct &&
          !productCodesMatchCatalog(rowProduct, folder.productCode, folder.name)
        ) {
          return res.status(400).json({
            success: false,
            message: 'Folder does not belong to this product.',
          });
        }
        doc.pathTopicFolderId = folder._id;
        doc.topic = folder.name;
        const incomingProduct = normalizeProductCode(req.body.productCode);
        doc.productCode = incomingProduct || folder.productCode || doc.productCode;
        if (!doc.subject) {
          const { resolvePathsPlaceholderSubject } = await import('../services/pathTopicFolderService.js');
          const pathsSubject = await resolvePathsPlaceholderSubject(folder.productCode);
          doc.subject = pathsSubject._id;
          doc.board = pathsSubject.board || doc.board;
        }
      }
    }

    if (req.body.catalogOrder !== undefined) {
      const n = Number(req.body.catalogOrder);
      if (Number.isFinite(n) && n >= 1) {
        doc.catalogOrder = Math.floor(n);
      }
    }

    if (channel === 'ott' && req.body.publishSchedule !== undefined) {
      doc.publishSchedule = normalizePublishScheduleInput(req.body.publishSchedule);
      doc.markModified('publishSchedule');
    }

    const fileUrlChanged = req.body.fileUrl !== undefined;
    const pathFolderChanged = req.body.pathTopicFolderId !== undefined;
    await doc.save();

    if (pathFolderChanged) {
      invalidateAdminLearningPathCacheForRequest(req);
    }

    let provision = null;
    if (channel === 'ott' && fileUrlChanged) {
      try {
        const { provisionOttVideoAssets, applyOttProvisionToContent } = await import(
          '../services/ottVideoProvisionService.js'
        );
        provision = await provisionOttVideoAssets({
          fileUrl: doc.fileUrl,
          title: doc.title,
          fileSizeBytes: doc.fileSizeBytes || doc.size || 0,
        });
        await applyOttProvisionToContent(doc, provision);
      } catch (provisionErr) {
        console.error('[OTT_PROVISION] update failed:', provisionErr);
        provision = { warnings: [provisionErr?.message || 'Cloud provisioning failed'] };
      }
    }

    const data = await Content.findById(doc._id)
      .populate('subject', 'name classNumber productCode')
      .lean();
    const responseData =
      channel === 'ott' ? attachOttPublishState([data])[0] : data;
    if (!pathFolderChanged) {
      invalidateAdminLearningPathCacheForRequest(req);
    }
    res.json({
      success: true,
      data: responseData,
      message: 'Updated',
      provision: provision
        ? {
            downloadUrl: provision.downloadUrl || '',
            streamVideoId: provision.streamVideoId || '',
            warnings: provision.warnings || [],
          }
        : undefined,
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to update' });
  }
}

export async function deleteChannelContentHandler(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid id' });
    }
    const doc = await Content.findById(id);
    if (!doc) return res.status(404).json({ success: false, message: 'Not found' });
    const set = { isActive: false };
    if (doc.contentChannel === 'ott') {
      // F-9: OTT delete frees the Bunny Stream copy and the uploaded file. The record stays hidden (not removed)
      // because periods, progress, downloads and watch history still reference it.
      try {
        await purgeOttContentMedia(doc);
      } catch (err) {
        return res.status(502).json({ success: false, message: `Video not deleted: ${err.message}` });
      }
      Object.assign(set, { streamVideoId: '', downloadUrl: '', storageKey: '' });
    }
    await Content.updateOne({ _id: doc._id }, { $set: set });
    invalidateAdminLearningPathCacheForRequest(req);
    res.json({ success: true, message: doc.contentChannel === 'ott' ? 'Deleted' : 'Removed' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to delete' });
  }
}

/** Bulk set catalogOrder (1-based) for path topic sequencing. */
export async function reorderChannelContentHandler(req, res) {
  try {
    const orderedIds = req.body?.orderedIds;
    if (!Array.isArray(orderedIds) || !orderedIds.length) {
      return res.status(400).json({ success: false, message: 'orderedIds array is required' });
    }
    const updates = [];
    for (let i = 0; i < orderedIds.length; i += 1) {
      const id = String(orderedIds[i] || '').trim();
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(400).json({ success: false, message: `Invalid id at position ${i + 1}` });
      }
      updates.push(
        Content.updateOne(
          { _id: id, isActive: { $ne: false } },
          { $set: { catalogOrder: i + 1 } },
        ),
      );
    }
    await Promise.all(updates);
    invalidateAdminLearningPathCacheForRequest(req);
    res.json({ success: true, message: 'Order saved' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to reorder' });
  }
}

export async function getSchoolOttRestrictionsHandler(req, res) {
  try {
    const school = await School.findById(req.params.schoolId).lean();
    if (!school) return res.status(404).json({ success: false, message: 'School not found' });
    res.json({ success: true, data: mergeOttRestrictions(school) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load restrictions' });
  }
}

export async function listSchoolOttAccessVideosHandler(req, res) {
  try {
    const school = await School.findById(req.params.schoolId)
      .select('name productCodes primaryProductCode productAssignments schoolDetails')
      .lean();
    if (!school) return res.status(404).json({ success: false, message: 'School not found' });

    const { getSchoolProductAssignments, filterOttContentsForSchoolLicense } = await import(
      '../utils/schoolOttCatalog.js'
    );
    const assignments = getSchoolProductAssignments(school);
    if (!assignments.length) {
      return res.json({
        success: true,
        data: [],
        message:
          'No products assigned to this school. Assign products in School management first.',
      });
    }

    let rows = await Content.find({ contentChannel: 'ott', isActive: { $ne: false } })
      .populate('subject', 'name classNumber productCode')
      .sort({ catalogOrder: 1, createdAt: 1 })
      .lean();

    rows = filterOttContentsForSchoolLicense(rows, school);
    const { enrichContentsWithFileSize } = await import('../utils/contentFileSize.js');
    const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
    rows = await enrichContentsWithFileSize(rows, { persist: false, probeRemote: false });
    rows = rows.map((row) => mapContentMediaUrls(row));
    const { compareVideosByChapter } = await import('../utils/catalogOrder.js');
    rows.sort(compareVideosByChapter);

    res.json({
      success: true,
      data: rows,
      meta: {
        assignmentCount: assignments.length,
        videoCount: rows.length,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list access videos' });
  }
}

export async function updateSchoolOttRestrictionsHandler(req, res) {
  try {
    const school = await School.findById(req.params.schoolId);
    if (!school) return res.status(404).json({ success: false, message: 'School not found' });

    const { filterOttContentsForSchoolLicense, pruneOttRestrictionsToLicensedCatalog } =
      await import('../utils/schoolOttCatalog.js');
    const licensedRows = filterOttContentsForSchoolLicense(
      await Content.find({ contentChannel: 'ott', isActive: { $ne: false } })
        .select('_id classNumber productCode subject contentChannel isActive')
        .populate('subject', 'name classNumber productCode')
        .lean(),
      school.toObject(),
    );
    const body = pruneOttRestrictionsToLicensedCatalog(req.body, licensedRows);
    const limitsError = validateOttQuotaLimits(body.limits) || validateStudentDownloadQuotas(body.studentDownloadQuotas);
    if (limitsError) {
      return res.status(400).json({ success: false, message: limitsError });
    }

    const preset = getOttPlanPreset(body.plan);
    school.ottRestrictions = {
      ...preset,
      ...school.ottRestrictions,
      ...body,
      plan: body.plan || school.ottRestrictions?.plan || preset.plan,
      status: body.status || school.ottRestrictions?.status || preset.status,
      limits: {
        ...preset.limits,
        schoolMonthlyDownloadGB: DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB,
        ...(school.ottRestrictions?.limits || {}),
        ...(body.limits || {}),
      },
      features: {
        ...preset.features,
        ...(school.ottRestrictions?.features || {}),
        ...(body.features || {}),
      },
      streaming: {
        ...preset.streaming,
        ...(school.ottRestrictions?.streaming || {}),
        ...(body.streaming || {}),
      },
      contentAccess: {
        ...preset.contentAccess,
        ...(school.ottRestrictions?.contentAccess || {}),
        ...(body.contentAccess || {}),
      },
      rules: Array.isArray(body.rules) ? body.rules : school.ottRestrictions?.rules || [],
      delivery: {
        webStreaming: false,
        mobileDownloads: true,
        ...(school.ottRestrictions?.delivery || {}),
        ...(body.delivery || {}),
      },
      studentDownloadQuotas: Array.isArray(body.studentDownloadQuotas)
        ? body.studentDownloadQuotas
        : school.ottRestrictions?.studentDownloadQuotas || [],
    };
    await school.save();
    const { getOttDeliverySettings, syncSchoolStreamViewLimits } = await import(
      '../services/ottStreamService.js'
    );
    const merged = mergeOttRestrictions(school.toObject());
    const delivery = getOttDeliverySettings(merged);
    await syncSchoolStreamViewLimits(school._id, delivery.maxVideoViews);
    res.json({ success: true, data: merged });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to update restrictions' });
  }
}

/** GET /api/admin/ott/restrictions — read-only (limits set by super admin) */
export async function getAdminOwnOttRestrictionsHandler(req, res) {
  try {
    const school = await resolveSchoolForAdminId(req.adminId);
    if (!school) {
      return res.status(404).json({ success: false, message: 'School not found for this admin' });
    }
    res.json({ success: true, data: mergeOttRestrictions(school) });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load restrictions' });
  }
}

/** GET /api/admin/ott/quota — school monthly GB usage (read-only) */
export async function getAdminOttQuotaHandler(req, res) {
  try {
    const { getQuotaStatusForAdmin } = await import('../services/ottDownloadService.js');
    const data = await getQuotaStatusForAdmin(req.adminId);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load quota' });
  }
}

/** GET /api/super-admin/ott/schools/:schoolId/quota */
export async function getSchoolOttQuotaHandler(req, res) {
  try {
    const school = await School.findById(req.params.schoolId).lean();
    if (!school) return res.status(404).json({ success: false, message: 'School not found' });
    const data = await getQuotaStatusForSchool(school);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load quota' });
  }
}

/** POST /api/super-admin/ott/schools/:schoolId/quota/reset — clears counted downloads this month */
export async function resetSchoolOttQuotaHandler(req, res) {
  try {
    const school = await School.findById(req.params.schoolId).lean();
    if (!school) return res.status(404).json({ success: false, message: 'School not found' });
    const monthKey = req.body?.monthKey;
    const reset = await resetSchoolOttQuotaForMonth(school._id, monthKey);
    const quota = await getQuotaStatusForSchool(school);
    res.json({
      success: true,
      message: `Reset ${reset.deletedCount} download record(s) for ${reset.monthKey}`,
      data: { ...reset, quota },
    });
  } catch (err) {
    const status = err.status || 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to reset quota' });
  }
}

export async function listSchoolsForOttHandler(_req, res) {
  try {
    const schools = await School.find({ isActive: { $ne: false } })
      .select(
        'name adminUserId ottRestrictions primaryProductCode productCodes productAssignments schoolDetails',
      )
      .populate('adminUserId', 'email fullName schoolName')
      .sort({ name: 1 })
      .lean();
    res.json({
      success: true,
      data: schools.map((s) => ({
        _id: s._id,
        name: s.name,
        adminEmail: s.adminUserId?.email,
        primaryProductCode: s.primaryProductCode,
        productCodes: s.productCodes || [],
        productAssignments: s.productAssignments || [],
        restrictions: mergeOttRestrictions(s),
      })),
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list schools' });
  }
}

/** GET /api/super-admin/ott/cloud-status — Bunny + Spaces config (no secrets). */
export async function getOttCloudStatusHandler(req, res) {
  try {
    const { isBunnyStreamConfigured, getBunnyConfig, isBunnyCdnConfigured } = await import(
      '../services/bunnyOttService.js'
    );
    const { isCloudStorageEnabled } = await import('../services/cloud-storage.js');
    const bunny = getBunnyConfig();
    res.json({
      success: true,
      data: {
        bunnyStream: isBunnyStreamConfigured(),
        bunnyCdn: isBunnyCdnConfigured(),
        bunnyLibraryId: bunny.streamLibraryId || null,
        bunnyCdnHostname: bunny.cdnHostname || null,
        spaces: isCloudStorageEnabled(),
        storageProvider: process.env.CLOUD_STORAGE_PROVIDER || 'local',
        publicApiUrl: process.env.PUBLIC_API_URL || process.env.OTT_VIDEO_PUBLIC_BASE_URL || null,
        downloadDelivery: isBunnyCdnConfigured() ? 'bunny_cdn' : 'origin_direct',
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to read cloud status' });
  }
}

/** GET /api/super-admin/ott/content/:id/preview — catalog playback (no school OTT restrictions). */
export async function getSuperAdminOttCatalogPreviewHandler(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid id' });
    }
    const content = await Content.findById(id).lean();
    if (!content || content.isActive === false || content.contentChannel !== 'ott') {
      return res.status(404).json({ success: false, message: 'OTT video not found' });
    }

    const { mapContentMediaUrls } = await import('../utils/mediaUrl.js');
    const row = mapContentMediaUrls(content);
    const streamVideoId = String(row.streamVideoId || '').trim();

    if (streamVideoId) {
      const { generateStreamPlaybackUrl } = await import('../services/bunnyOttService.js');
      try {
        const playback = await generateStreamPlaybackUrl(streamVideoId);
        return res.json({
          success: true,
          data: {
            mode: 'stream',
            title: row.title || 'Video',
            contentId: String(row._id),
            ...playback,
          },
        });
      } catch (streamErr) {
        console.warn('[OTT_PREVIEW] stream fallback to file', id, streamErr?.message || streamErr);
      }
    }

    const sources = [row.fileUrl, row.downloadUrl].map((s) => String(s || '').trim()).filter(Boolean);
    if (!sources.length) {
      return res.status(404).json({
        success: false,
        message: 'No playable media for this video. Re-upload or provision it in OTT Studio.',
      });
    }
    // The local /uploads copy of an OTT video is not served (S-3), so only a Bunny stream or cloud copy can play.
    const isLocalUpload = (src) => new URL(src, 'http://local').pathname.startsWith('/uploads/');
    const playbackSource = sources.find((s) => !isLocalUpload(s));
    if (!playbackSource) {
      return res.status(409).json({
        success: false,
        code: 'STREAM_NOT_READY',
        message: streamVideoId
          ? 'Bunny could not be reached for this video. Try Preview again in a minute.'
          : 'This video is still being sent to Bunny. Try Preview again in a minute. If it still does not play, use Sync to cloud.',
      });
    }

    return res.json({
      success: true,
      data: {
        mode: 'file',
        title: row.title || 'Video',
        contentId: String(row._id),
        fileUrl: row.fileUrl || '',
        downloadUrl: row.downloadUrl || '',
        playbackSource,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load preview' });
  }
}

/** POST /api/super-admin/ott/content/:id/provision — push existing OTT video to Bunny + Spaces. */
export async function provisionOttContentHandler(req, res) {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid id' });
    }
    const doc = await Content.findById(id);
    if (!doc || doc.isActive === false || doc.contentChannel !== 'ott') {
      return res.status(404).json({ success: false, message: 'OTT video not found' });
    }

    const { provisionOttVideoAssets, applyOttProvisionToContent } = await import(
      '../services/ottVideoProvisionService.js'
    );
    const provision = await provisionOttVideoAssets({
      fileUrl: doc.fileUrl,
      title: doc.title,
      fileSizeBytes: doc.fileSizeBytes || doc.size || 0,
    });
    await applyOttProvisionToContent(doc, provision);

    console.log('[OTT_PROVISION] manual', id, {
      streamVideoId: provision.streamVideoId || null,
      downloadUrl: provision.downloadUrl ? 'set' : null,
      warnings: provision.warnings,
    });

    res.json({
      success: true,
      data: doc,
      provision: {
        downloadUrl: provision.downloadUrl || '',
        streamVideoId: provision.streamVideoId || '',
        warnings: provision.warnings || [],
      },
      message:
        provision.streamVideoId && provision.downloadUrl
          ? 'Synced for download + streaming'
          : provision.streamVideoId
            ? 'Stream ready — download URL saved'
            : provision.downloadUrl
              ? 'Download ready — Bunny Stream sync incomplete'
              : 'Cloud sync incomplete — see warnings',
    });
  } catch (err) {
    console.error('[OTT_PROVISION] manual failed:', err);
    res.status(500).json({ success: false, message: err.message || 'Provision failed' });
  }
}
