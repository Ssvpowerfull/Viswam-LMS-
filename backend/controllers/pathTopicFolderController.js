import {
  createPathTopicFolder,
  deletePathTopicFolder,
  listPathTopicFolders,
  reactivatePathTopicFolder,
  reorderPathTopicFolders,
  syncPathTopicFoldersFromContent,
  updatePathTopicFolder,
} from '../services/pathTopicFolderService.js';

export async function listPathTopicFoldersHandler(req, res) {
  try {
    const includeInactive =
      req.user?.role === 'super-admin' &&
      (req.query.includeInactive === '1' || req.query.includeInactive === 'true');
    const rows = await listPathTopicFolders(req.query.productCode, { includeInactive });
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list folders' });
  }
}

/** School admin / teacher / student — folders scoped to licensed products and classes. */
export async function listLicensedPathTopicFoldersHandler(req, res) {
  try {
    const { listLicensedPathTopicFoldersForRequest } = await import(
      '../services/licensedPathTopicFolderService.js'
    );
    const rows = await listLicensedPathTopicFoldersForRequest(req, req.query.productCode);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list folders' });
  }
}

export async function reactivatePathTopicFolderHandler(req, res) {
  try {
    const doc = await reactivatePathTopicFolder(req.params.id);
    res.json({ success: true, data: doc, message: 'Folder restored' });
  } catch (err) {
    const status = String(err.message || '').includes('not found') ? 404 : 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to restore folder' });
  }
}

export async function createPathTopicFolderHandler(req, res) {
  try {
    const doc = await createPathTopicFolder({
      productCode: req.body.productCode,
      name: req.body.name,
      parentFolderId: req.body.parentFolderId,
    });
    res.status(201).json({ success: true, data: doc });
  } catch (err) {
    const raw = String(err?.message || '');
    const isDup =
      err?.code === 11000 || raw.includes('E11000') || raw.includes('duplicate key');
    const message = isDup
      ? 'A folder with this name already exists at this level'
      : raw || 'Failed to create folder';
    res.status(400).json({ success: false, message });
  }
}

export async function updatePathTopicFolderHandler(req, res) {
  try {
    const doc = await updatePathTopicFolder(req.params.id, {
      name: req.body.name,
      sortOrder: req.body.sortOrder,
    });
    res.json({ success: true, data: doc });
  } catch (err) {
    const status = String(err.message || '').includes('not found') ? 404 : 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to update folder' });
  }
}

export async function deletePathTopicFolderHandler(req, res) {
  try {
    await deletePathTopicFolder(req.params.id);
    res.json({ success: true, message: 'Folder deleted' });
  } catch (err) {
    const status = String(err.message || '').includes('not found') ? 404 : 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to delete folder' });
  }
}

export async function reorderPathTopicFoldersHandler(req, res) {
  try {
    await reorderPathTopicFolders({
      productCode: req.body?.productCode,
      parentFolderId: req.body?.parentFolderId,
      orderedIds: req.body?.orderedIds,
    });
    res.json({ success: true, message: 'Folder order saved' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to reorder folders' });
  }
}

export async function syncPathTopicFoldersFromContentHandler(req, res) {
  try {
    const stats = await syncPathTopicFoldersFromContent(req.body?.productCode || req.query?.productCode);
    const rows = await listPathTopicFolders(req.query?.productCode || req.body?.productCode);
    res.json({
      success: true,
      data: rows,
      message:
        stats.created || stats.linked
          ? `Imported ${stats.created} folder${stats.created === 1 ? '' : 's'} from OTT topics`
          : 'No OTT topic folders to import',
      stats,
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to sync folders from content' });
  }
}
