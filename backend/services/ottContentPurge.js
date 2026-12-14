import Content from '../models/Content.js';
import { deleteFromConfiguredStorage } from './cloud-storage.js';
import { deleteBunnyStreamVideo } from './bunnyOttService.js';

async function usedByOtherContent(doc, filter) {
  return Boolean(await Content.exists({ _id: { $ne: doc._id }, ...filter }));
}

const defaults = {
  isShared: usedByOtherContent,
  deleteStored: deleteFromConfiguredStorage,
  deleteStream: deleteBunnyStreamVideo,
};

/**
 * Permanently delete an OTT video's stored copies: the uploaded file(s) (local disk or Spaces), then the Bunny Stream video.
 * Copies another Content still points at are kept. Throws on the first failure, so the caller keeps the record and can retry.
 * Returns what was deleted.
 */
export async function purgeOttContentMedia(doc, deps = defaults) {
  const { isShared, deleteStored, deleteStream } = { ...defaults, ...deps };
  const deleted = [];
  const provider = String(doc.storageProvider || '').toLowerCase();
  if ((provider === 's3' || provider === 'spaces') && doc.storageKey && !(await isShared(doc, { storageKey: doc.storageKey }))) {
    await deleteStored({ storageKey: doc.storageKey, storageProvider: provider });
    deleted.push(`storage:${doc.storageKey}`);
  }
  const localUrls = [...new Set([doc.fileUrl, ...(doc.fileUrls || []), doc.downloadUrl].filter((u) => typeof u === 'string' && u.startsWith('/uploads/')))];
  for (const url of localUrls) {
    if (await isShared(doc, { $or: [{ fileUrl: url }, { fileUrls: url }, { downloadUrl: url }] })) continue;
    await deleteStored({ fileUrl: url, storageProvider: 'local' });
    deleted.push(`file:${url}`);
  }
  if (doc.streamVideoId && !(await isShared(doc, { streamVideoId: doc.streamVideoId }))) {
    await deleteStream(doc.streamVideoId);
    deleted.push(`stream:${doc.streamVideoId}`);
  }
  return deleted;
}
