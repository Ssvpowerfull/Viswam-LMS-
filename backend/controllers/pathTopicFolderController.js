import {
  createPathTopicFolder,
  deletePathTopicFolder,
  listPathTopicFolders,
  reorderPathTopicFolders,
  updatePathTopicFolder,
} from '../services/pathTopicFolderService.js';

export async function listPathTopicFoldersHandler(req, res) {
  try {
    const rows = await listPathTopicFolders(req.query.productCode);
    res.json({ success: true, data: rows });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list folders' });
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
    res.status(400).json({ success: false, message: err.message || 'Failed to create folder' });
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
    await reorderPathTopicFolders(req.body?.orderedIds);
    res.json({ success: true, message: 'Folder order saved' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to reorder folders' });
  }
}
