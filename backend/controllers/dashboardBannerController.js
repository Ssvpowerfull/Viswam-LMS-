import {
  createDashboardBanner,
  deleteDashboardBanner,
  getDashboardBannerById,
  listActiveDashboardBanners,
  listDashboardBanners,
  reorderDashboardBanners,
  updateDashboardBanner,
} from '../services/dashboardBannerService.js';

export async function listActiveDashboardBannersHandler(req, res) {
  try {
    const role = String(req.user?.role || '').toLowerCase();
    // Students see shared "all" banners; teachers/admins get role-targeted + all.
    const audience =
      role === 'teacher' ? 'teacher' : role === 'admin' ? 'admin' : 'all';
    const data = await listActiveDashboardBanners(audience);
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load banners' });
  }
}

export async function listDashboardBannersHandler(req, res) {
  try {
    const includeInactive =
      req.query.includeInactive === '1' || req.query.includeInactive === 'true';
    const data = await listDashboardBanners({ includeInactive });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list banners' });
  }
}

export async function getDashboardBannerHandler(req, res) {
  try {
    const data = await getDashboardBannerById(req.params.id);
    res.json({ success: true, data });
  } catch (err) {
    const status = String(err.message || '').includes('not found') ? 404 : 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to load banner' });
  }
}

export async function createDashboardBannerHandler(req, res) {
  try {
    const data = await createDashboardBanner(req.body);
    res.status(201).json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to create banner' });
  }
}

export async function updateDashboardBannerHandler(req, res) {
  try {
    const data = await updateDashboardBanner(req.params.id, req.body);
    res.json({ success: true, data });
  } catch (err) {
    const status = String(err.message || '').includes('not found') ? 404 : 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to update banner' });
  }
}

export async function deleteDashboardBannerHandler(req, res) {
  try {
    const data = await deleteDashboardBanner(req.params.id);
    res.json({ success: true, data, message: 'Banner deleted' });
  } catch (err) {
    const status = String(err.message || '').includes('not found') ? 404 : 400;
    res.status(status).json({ success: false, message: err.message || 'Failed to delete banner' });
  }
}

export async function reorderDashboardBannersHandler(req, res) {
  try {
    const data = await reorderDashboardBanners(req.body?.orderedIds);
    res.json({ success: true, data, message: 'Banner order saved' });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to reorder banners' });
  }
}

export async function uploadDashboardBannerImageHandler(req, res) {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'No banner image provided' });
    }
    const bannerImageUrl = `/uploads/dashboard-banners/${req.file.filename}`;
    res.json({
      success: true,
      bannerImageUrl,
      filename: req.file.filename,
      originalName: req.file.originalname,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to upload banner image' });
  }
}
