import mongoose from 'mongoose';
import PathTopicFolder from '../models/PathTopicFolder.js';
import Content from '../models/Content.js';
import Subject from '../models/Subject.js';
import { normalizeProductCode, productCodeToLegacyBoard } from '../constants/products.js';
import { productCodesMatchCatalog } from '../utils/productCatalogMatch.js';

const PATHS_SUBJECT_NAME = 'Learning Paths';

/** All DB product codes that belong to the same catalog product (e.g. IIT_RISERS + IIT___RISERS). */
async function resolveFolderProductCodes(productCode) {
  const code = normalizeProductCode(productCode);
  if (!code) return [];

  const { expandProductCodesForCatalogLookup } = await import('./productLicenseService.js');
  const { matchPlatformProduct } = await import('../utils/productCatalogMatch.js');
  const out = new Set(expandProductCodesForCatalogLookup([code]));

  const catalog = matchPlatformProduct(code);
  if (catalog?.key) {
    const Product = (await import('../models/Product.js')).default;
    const products = await Product.find({ isActive: { $ne: false } }).select('code name').lean();
    for (const row of products) {
      if (matchPlatformProduct(row.code, row.name)?.key === catalog.key) {
        out.add(normalizeProductCode(row.code));
      }
    }
    const folderCodes = await PathTopicFolder.distinct('productCode');
    for (const folderCode of folderCodes) {
      if (productCodesMatchCatalog(code, folderCode)) {
        out.add(normalizeProductCode(folderCode));
      }
    }
  }

  return [...out];
}

function normalizeParentFolderId(parentFolderId) {
  const raw = String(parentFolderId || '').trim();
  if (!raw) return null;
  if (!mongoose.Types.ObjectId.isValid(raw)) {
    throw new Error('Invalid parent folder');
  }
  return raw;
}

function siblingQuery(productCode, parentFolderId) {
  const q = {
    productCode,
    isActive: { $ne: false },
  };
  if (parentFolderId) {
    q.parentFolderId = parentFolderId;
  } else {
    q.$or = [{ parentFolderId: null }, { parentFolderId: { $exists: false } }];
  }
  return q;
}

/** Match folder by product + parent + name (includes soft-deleted rows). */
function folderByNameQuery(productCode, parentFolderId, name) {
  const q = { productCode, name };
  if (parentFolderId) {
    q.parentFolderId = parentFolderId;
  } else {
    q.$or = [{ parentFolderId: null }, { parentFolderId: { $exists: false } }];
  }
  return q;
}

async function nextSiblingSortOrder(productCode, parentFolderId) {
  const max = await PathTopicFolder.findOne(siblingQuery(productCode, parentFolderId))
    .sort({ sortOrder: -1 })
    .select('sortOrder')
    .lean();
  return (typeof max?.sortOrder === 'number' ? max.sortOrder : 0) + 1;
}

export async function resolvePathsPlaceholderSubject(productCode) {
  const code = normalizeProductCode(productCode);
  if (!code) throw new Error('Product code is required');

  let subject = await Subject.findOne({
    productCode: code,
    name: PATHS_SUBJECT_NAME,
    classNumber: '',
  });

  if (!subject) {
    subject = await Subject.create({
      name: PATHS_SUBJECT_NAME,
      board: productCodeToLegacyBoard(code),
      productCode: code,
      classNumber: '',
      isActive: true,
      createdBy: 'super-admin',
    });
  } else if (subject.isActive === false) {
    subject.isActive = true;
    await subject.save();
  }

  return subject;
}

export async function listPathTopicFolders(productCode, options = {}) {
  const code = normalizeProductCode(productCode);
  const q = {};
  if (!options.includeInactive) {
    q.isActive = { $ne: false };
  }
  if (code) {
    const lookupCodes = await resolveFolderProductCodes(code);
    q.productCode = lookupCodes.length > 1 ? { $in: lookupCodes } : code;
  }

  return PathTopicFolder.find(q).sort({ sortOrder: 1, name: 1 }).lean();
}

/** Restore a soft-deleted folder so it appears in Paths and school dashboards again. */
export async function reactivatePathTopicFolder(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error('Invalid folder id');

  const folder = await PathTopicFolder.findById(id);
  if (!folder) throw new Error('Folder not found');
  if (folder.isActive !== false) return folder;

  folder.isActive = true;
  folder.sortOrder = await nextSiblingSortOrder(
    folder.productCode,
    folder.parentFolderId ? String(folder.parentFolderId) : null,
  );
  await folder.save();
  return folder;
}

export async function createPathTopicFolder({ productCode, name, parentFolderId }) {
  const code = normalizeProductCode(productCode);
  const trimmedName = String(name || '').trim();
  if (!code) throw new Error('Product code is required');
  if (!trimmedName) throw new Error('Folder name is required');

  const parentId = normalizeParentFolderId(parentFolderId);
  if (parentId) {
    const parent = await PathTopicFolder.findOne({
      _id: parentId,
      productCode: code,
      isActive: { $ne: false },
    });
    if (!parent) throw new Error('Parent folder not found');
  }

  const existing = await PathTopicFolder.findOne({
    ...siblingQuery(code, parentId),
    name: trimmedName,
  });
  if (existing) {
    throw new Error('A folder with this name already exists at this level');
  }

  const inactive = await PathTopicFolder.findOne({
    ...folderByNameQuery(code, parentId, trimmedName),
    isActive: false,
  });
  if (inactive) {
    inactive.isActive = true;
    inactive.sortOrder = await nextSiblingSortOrder(code, parentId);
    await inactive.save();
    return inactive;
  }

  const sortOrder = await nextSiblingSortOrder(code, parentId);

  return PathTopicFolder.create({
    productCode: code,
    parentFolderId: parentId,
    name: trimmedName,
    sortOrder,
    createdBy: 'super-admin',
  });
}

export async function updatePathTopicFolder(id, { name, sortOrder }) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error('Invalid folder id');

  const folder = await PathTopicFolder.findById(id);
  if (!folder || folder.isActive === false) throw new Error('Folder not found');

  if (name !== undefined) {
    const trimmedName = String(name || '').trim();
    if (!trimmedName) throw new Error('Folder name is required');
    const parentId = folder.parentFolderId ? String(folder.parentFolderId) : null;
    const duplicate = await PathTopicFolder.findOne({
      _id: { $ne: folder._id },
      ...siblingQuery(folder.productCode, parentId),
      name: trimmedName,
    });
    if (duplicate) throw new Error('A folder with this name already exists at this level');
    folder.name = trimmedName;
    await Content.updateMany(
      { pathTopicFolderId: folder._id, isActive: { $ne: false } },
      { $set: { topic: trimmedName } },
    );
  }

  if (sortOrder !== undefined) {
    const n = Number(sortOrder);
    if (Number.isFinite(n) && n >= 0) folder.sortOrder = Math.floor(n);
  }

  await folder.save();
  return folder;
}

async function deactivateFolderTree(folderId) {
  const children = await PathTopicFolder.find({
    parentFolderId: folderId,
    isActive: { $ne: false },
  })
    .select('_id')
    .lean();

  for (const child of children) {
    await deactivateFolderTree(child._id);
  }

  await PathTopicFolder.updateOne({ _id: folderId }, { $set: { isActive: false } });
  await Content.updateMany(
    { pathTopicFolderId: folderId, isActive: { $ne: false } },
    { $unset: { pathTopicFolderId: 1, topic: 1 } },
  );
}

export async function deletePathTopicFolder(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error('Invalid folder id');

  const folder = await PathTopicFolder.findById(id);
  if (!folder || folder.isActive === false) throw new Error('Folder not found');

  await deactivateFolderTree(folder._id);
  return folder;
}

export async function reorderPathTopicFolders({ productCode, parentFolderId, orderedIds }) {
  const code = normalizeProductCode(productCode);
  if (!code) throw new Error('Product code is required');

  if (!Array.isArray(orderedIds) || !orderedIds.length) {
    throw new Error('orderedIds array is required');
  }

  const parentId = normalizeParentFolderId(parentFolderId);
  const normalizedIds = orderedIds.map((value, index) => {
    const id = String(value || '').trim();
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new Error(`Invalid id at position ${index + 1}`);
    }
    return id;
  });

  if (new Set(normalizedIds).size !== normalizedIds.length) {
    throw new Error('Folder order contains duplicate ids');
  }

  const siblings = await PathTopicFolder.find(siblingQuery(code, parentId)).select('_id').lean();
  const siblingIds = siblings.map((folder) => String(folder._id));
  if (
    siblingIds.length !== normalizedIds.length ||
    siblingIds.some((id) => !normalizedIds.includes(id))
  ) {
    throw new Error('Folder order must include every active folder at this level');
  }

  await PathTopicFolder.bulkWrite(
    normalizedIds.map((id, index) => ({
      updateOne: {
        filter: { _id: id },
        update: { $set: { sortOrder: index + 1 } },
      },
    })),
  );
}

export async function getPathTopicFolderById(id) {
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  return PathTopicFolder.findOne({ _id: id, isActive: { $ne: false } }).lean();
}

/** Import root-level folders from existing OTT / learning-path content topic names. */
export async function syncPathTopicFoldersFromContent(productCode) {
  const code = productCode ? normalizeProductCode(productCode) : null;
  const contentQuery = {
    isActive: { $ne: false },
    contentChannel: { $in: ['ott', 'learning_path'] },
    topic: { $exists: true, $nin: [null, ''] },
  };
  if (code) contentQuery.productCode = code;

  const rows = await Content.find(contentQuery)
    .select('productCode topic pathTopicFolderId')
    .lean();

  const topicsByProduct = new Map();
  for (const row of rows) {
    const pCode = normalizeProductCode(row.productCode);
    const topicName = String(row.topic || '').trim();
    if (!pCode || !topicName) continue;
    if (!topicsByProduct.has(pCode)) topicsByProduct.set(pCode, new Set());
    topicsByProduct.get(pCode).add(topicName);
  }

  let created = 0;
  let linked = 0;

  for (const [pCode, topicNames] of topicsByProduct) {
    for (const topicName of topicNames) {
      let folder = await PathTopicFolder.findOne({
        ...siblingQuery(pCode, null),
        name: topicName,
      });

      if (!folder) {
        folder = await createPathTopicFolder({
          productCode: pCode,
          name: topicName,
          parentFolderId: null,
        });
        created += 1;
      }

      const linkResult = await Content.updateMany(
        {
          isActive: { $ne: false },
          productCode: pCode,
          contentChannel: { $in: ['ott', 'learning_path'] },
          topic: topicName,
          $or: [{ pathTopicFolderId: { $exists: false } }, { pathTopicFolderId: null }],
        },
        { $set: { pathTopicFolderId: folder._id } },
      );
      linked += linkResult.modifiedCount || 0;
    }
  }

  return { created, linked, products: topicsByProduct.size };
}

/**
 * Folder an OTT upload goes into when the uploader typed a Chapter name but picked no folder:
 * an existing folder of that name (any letter case, top level preferred), else a new top-level one.
 * Without a folder students never see the video (My Programs lists folders only).
 */
export async function findOrCreateFolderForChapter(productCode, chapterName) {
  const code = normalizeProductCode(productCode);
  const name = String(chapterName || '').trim();
  if (!code || !name) return null;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const matches = await PathTopicFolder.find({
    productCode: code,
    isActive: { $ne: false },
    name: { $regex: `^${escaped}$`, $options: 'i' },
  })
    .sort({ parentFolderId: 1, sortOrder: 1 })
    .lean();
  const existing = matches.find((f) => !f.parentFolderId) || matches[0];
  if (existing) return existing;
  return createPathTopicFolder({ productCode: code, name, parentFolderId: null });
}
