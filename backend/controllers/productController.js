import mongoose from 'mongoose';
import {
  seedProductsIfEmpty,
  listProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  getAdminProductWorkspace,
  upsertProductClassLicenses,
  assignProductsToAdmin,
} from '../services/productService.js';

export async function listProductsHandler(req, res) {
  try {
    const data = await listProducts({ activeOnly: req.query.all !== '1' });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to list products' });
  }
}

export async function seedProductsHandler(_req, res) {
  try {
    await seedProductsIfEmpty();
    const data = await listProducts({ activeOnly: false });
    res.json({
      success: true,
      data,
      message:
        data.length > 0
          ? 'Default sample products loaded (catalog was empty)'
          : 'Catalog already has products; seed skipped',
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to seed products' });
  }
}

export async function createProductHandler(req, res) {
  try {
    const doc = await createProduct(req.body);
    res.status(201).json({ success: true, data: doc });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to create product' });
  }
}

export async function updateProductHandler(req, res) {
  try {
    const doc = await updateProduct(req.params.code, req.body);
    res.json({ success: true, data: doc });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to update product' });
  }
}

export async function deleteProductHandler(req, res) {
  try {
    const data = await deleteProduct(req.params.code);
    const detached =
      (Number(data?.detachedSchools) || 0) + (Number(data?.detachedAdmins) || 0);
    res.json({
      success: true,
      data,
      message:
        detached > 0
          ? `Product deleted (removed from ${detached} school assignment(s))`
          : 'Product deleted',
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to delete product' });
  }
}

export async function adminProductWorkspaceHandler(req, res) {
  try {
    const adminId =
      req.adminId || (req.user?.role === 'admin' ? req.userId : null);
    if (!adminId) {
      return res.status(400).json({
        success: false,
        message: 'School admin context is required for product workspace',
      });
    }
    const lite = req.query.lite === '1' || req.query.summary === 'programs';
    const data = await getAdminProductWorkspace(adminId, { lite });
    if (!data) {
      return res.status(404).json({ success: false, message: 'Admin not found' });
    }
    res.json({ success: true, data });
  } catch (err) {
    console.error('Admin product workspace:', err);
    res.status(500).json({ success: false, message: 'Failed to load product workspace' });
  }
}

export async function adminUpsertProductScopeHandler(_req, res) {
  res.status(403).json({
    success: false,
    message:
      'Book strength is set by platform admin when the school is created or updated. School admins cannot change limits.',
  });
}

export async function superAdminAssignSchoolProductsHandler(req, res) {
  try {
    const { productCodes = [], primaryProductCode } = req.body;
    const adminId = req.params.adminId || req.params.id;
    if (!mongoose.Types.ObjectId.isValid(adminId)) {
      return res.status(400).json({ success: false, message: 'Invalid school admin id' });
    }
    const codes = await assignProductsToAdmin(adminId, productCodes, primaryProductCode);
    res.json({ success: true, data: { productCodes: codes } });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to assign products' });
  }
}

export async function importSubjectsFromProductHandler(req, res) {
  try {
    const { provisionProductCurriculum } = await import('../services/productCatalogService.js');
    const data = await provisionProductCurriculum(req.params.code, {
      classNumbers: req.body?.classNumbers,
      classesFrom: req.body?.classesFrom,
      classesTo: req.body?.classesTo,
    });
    const removed =
      (data.classesDeactivated || 0) + (data.subjectsDeactivated || 0);
    const added =
      (data.classesCreated || 0) + (data.subjectsCreated || 0);
    const parts = [];
    if (added) parts.push(`added ${added} row(s)`);
    if (removed) parts.push(`removed ${removed} from catalog`);
    res.json({
      success: true,
      data,
      message: parts.length
        ? `Curriculum synced (${parts.join('; ')})`
        : 'Curriculum already matches product catalog',
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Setup failed' });
  }
}

export async function getProductCurriculumHandler(req, res) {
  try {
    const { getProductCurriculum } = await import('../services/productCatalogService.js');
    const data = await getProductCurriculum(req.params.code);
    if (!data) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Failed to load curriculum' });
  }
}

export async function resolveAbacusOttSubjectHandler(req, res) {
  try {
    const { ensureAbacusOttSubjectId } = await import('../services/productCatalogService.js');
    const level = String(req.query.level || req.body?.level || '').trim();
    const classNumber = String(req.query.classNumber || req.body?.classNumber || '1').trim();
    const category = String(
      req.query.abacusCategory || req.body?.abacusCategory || '',
    ).trim();
    if (!level) {
      return res.status(400).json({ success: false, message: 'level is required' });
    }
    const subjectId = await ensureAbacusOttSubjectId(
      req.params.code,
      level,
      classNumber,
      category,
    );
    res.json({
      success: true,
      data: { subjectId, level, classNumber: classNumber || '1' },
    });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Could not resolve Abacus subject' });
  }
}

export async function adminClassCapacityHandler(req, res) {
  try {
    const adminId = req.adminId || req.userId;
    const { classId, productCode } = req.query;
    const { getClassCapacityStatus } = await import('../services/productLicenseService.js');
    const data = await getClassCapacityStatus(adminId, classId, productCode);
    res.json({ success: true, data });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message || 'Failed to load capacity' });
  }
}
