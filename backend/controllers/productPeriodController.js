import {
  listProductPeriods,
  listProductPeriodsForProductCodes,
  createProductPeriod,
  updateProductPeriod,
  deleteProductPeriod,
  setProductPeriodContents,
  createProductPeriodSubtopic,
  deleteProductPeriodSubtopic,
  setProductPeriodSubtopicContents,
  loadProductPeriodContentOptions,
} from '../services/productPeriodService.js';
import { getProductAssignmentsForAdmin } from '../services/productLicenseService.js';
import { normalizeProductCode } from '../constants/products.js';

export async function superAdminListProductPeriods(req, res) {
  try {
    const productCode = req.query.productCode || req.params.productCode;
    if (!productCode) {
      return res.status(400).json({ success: false, message: 'productCode is required' });
    }
    const data = await listProductPeriods(productCode);
    res.json({ success: true, data });
  } catch (error) {
    console.error('superAdminListProductPeriods:', error);
    res.status(500).json({ success: false, message: error.message || 'Failed to load periods' });
  }
}

export async function superAdminSearchProductPeriodContent(req, res) {
  try {
    const productCode = req.query.productCode;
    if (!productCode) {
      return res.status(400).json({ success: false, message: 'productCode is required' });
    }
    const source = req.query.source === 'ott' ? 'ott' : req.query.source === 'studio' ? 'studio' : undefined;
    const data = await loadProductPeriodContentOptions(productCode, req.query.q, {
      classNumber: req.query.classNumber,
      subjectId: req.query.subjectId,
      source,
    });
    res.json({ success: true, data });
  } catch (error) {
    console.error('superAdminSearchProductPeriodContent:', error);
    res.status(500).json({ success: false, message: 'Failed to search content' });
  }
}

export async function superAdminCreateProductPeriod(req, res) {
  try {
    const { productCode, label, description, sortOrder } = req.body;
    const data = await createProductPeriod({ productCode, label, description, sortOrder });
    res.status(201).json({ success: true, data, message: 'Period created' });
  } catch (error) {
    const status = /required|not found/i.test(error.message) ? 400 : 500;
    res.status(status).json({ success: false, message: error.message || 'Failed to create period' });
  }
}

export async function superAdminUpdateProductPeriod(req, res) {
  try {
    const data = await updateProductPeriod(req.params.id, req.body);
    res.json({ success: true, data, message: 'Period updated' });
  } catch (error) {
    const status = error.message === 'Period not found' ? 404 : 500;
    res.status(status).json({ success: false, message: error.message || 'Failed to update period' });
  }
}

export async function superAdminDeleteProductPeriod(req, res) {
  try {
    await deleteProductPeriod(req.params.id);
    res.json({ success: true, message: 'Period deleted' });
  } catch (error) {
    const status = error.message === 'Period not found' ? 404 : 500;
    res.status(status).json({ success: false, message: error.message || 'Failed to delete period' });
  }
}

export async function superAdminSetProductPeriodContents(req, res) {
  try {
    const { contentIds = [], productCode } = req.body;
    const data = await setProductPeriodContents(req.params.id, contentIds, productCode);
    res.json({ success: true, data, message: 'Period content updated' });
  } catch (error) {
    const status = error.message === 'Period not found' ? 404 : 500;
    res.status(status).json({ success: false, message: error.message || 'Failed to assign content' });
  }
}

export async function superAdminCreateProductPeriodSubtopic(req, res) {
  try {
    const { label, description } = req.body;
    const data = await createProductPeriodSubtopic(req.params.id, { label, description });
    res.status(201).json({ success: true, data, message: 'Subtopic created' });
  } catch (error) {
    const status = /required|not found/i.test(error.message) ? 400 : 500;
    res.status(status).json({ success: false, message: error.message || 'Failed to create subtopic' });
  }
}

export async function superAdminDeleteProductPeriodSubtopic(req, res) {
  try {
    const data = await deleteProductPeriodSubtopic(req.params.periodId, req.params.subtopicId);
    res.json({ success: true, data, message: 'Subtopic deleted' });
  } catch (error) {
    const status = error.message === 'Subtopic not found' ? 404 : 500;
    res.status(status).json({ success: false, message: error.message || 'Failed to delete subtopic' });
  }
}

export async function superAdminSetProductPeriodSubtopicContents(req, res) {
  try {
    const { contentIds = [], productCode } = req.body;
    const data = await setProductPeriodSubtopicContents(
      req.params.periodId,
      req.params.subtopicId,
      contentIds,
      productCode,
    );
    res.json({ success: true, data, message: 'Subtopic content updated' });
  } catch (error) {
    const status = /not found|mismatch/i.test(error.message) ? 404 : 500;
    res.status(status).json({ success: false, message: error.message || 'Failed to assign content' });
  }
}

/** School admin + student: periods for all products licensed to the school. */
export async function listLicensedProductPeriods(req, res) {
  try {
    const adminId = req.adminId;
    if (!adminId) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }

    const assignments = await getProductAssignmentsForAdmin(adminId);
    const productCodes = [
      ...new Set(assignments.map((a) => normalizeProductCode(a.productCode)).filter(Boolean)),
    ];

    let data = [];
    if (req.query.productCode) {
      const want = normalizeProductCode(req.query.productCode);
      if (!productCodes.includes(want)) {
        return res.json({ success: true, data: [] });
      }
      data = await listProductPeriods(want);
    } else {
      data = await listProductPeriodsForProductCodes(productCodes);
    }

    const { filterProductPeriodsForSchoolAdmin } = await import(
      '../utils/schoolProductPeriods.js'
    );
    data = await filterProductPeriodsForSchoolAdmin(adminId, data);

    if (req.user?.role === 'admin' || req.user?.role === 'super-admin') {
      const {
        getProgressMapForAdmin,
        attachProgressToPeriods,
      } = await import('../services/productPeriodProgressService.js');
      const progressMap = await getProgressMapForAdmin(
        adminId,
        data.map((p) => p.id),
      );
      data = attachProgressToPeriods(data, progressMap);
    }

    res.json({ success: true, data });
  } catch (error) {
    console.error('listLicensedProductPeriods:', error);
    res.status(500).json({ success: false, message: 'Failed to load periods' });
  }
}

export async function adminTogglePeriodContentProgress(req, res) {
  try {
    const adminId = req.adminId;
    const { contentId, completed } = req.body;
    const { togglePeriodContentProgress } = await import(
      '../services/productPeriodProgressService.js'
    );
    await togglePeriodContentProgress(adminId, req.params.id, contentId, !!completed);
    return listLicensedProductPeriods(req, res);
  } catch (error) {
    res.status(400).json({ success: false, message: error.message || 'Failed to update progress' });
  }
}

export async function adminMarkPeriodComplete(req, res) {
  try {
    const adminId = req.adminId;
    const { hydrateProductPeriodContents } = await import('../services/productPeriodService.js');
    const ProductPeriod = (await import('../models/ProductPeriod.js')).default;
    const period = await ProductPeriod.findById(req.params.id).lean();
    if (!period) {
      return res.status(404).json({ success: false, message: 'Period not found' });
    }
    const [full] = await hydrateProductPeriodContents([period]);
    const total = full?.contents?.length ?? 0;

    const { markPeriodComplete } = await import('../services/productPeriodProgressService.js');
    await markPeriodComplete(adminId, req.params.id, total);
    return listLicensedProductPeriods(req, res);
  } catch (error) {
    res.status(400).json({ success: false, message: error.message || 'Failed to mark complete' });
  }
}

export async function adminRestudyPeriod(req, res) {
  try {
    const adminId = req.adminId;
    const { restudyPeriod } = await import('../services/productPeriodProgressService.js');
    await restudyPeriod(adminId, req.params.id);
    return listLicensedProductPeriods(req, res);
  } catch (error) {
    res.status(400).json({ success: false, message: error.message || 'Failed to reset period' });
  }
}
