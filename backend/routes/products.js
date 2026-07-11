import express from 'express';
import {
  listProductsHandler,
  createProductHandler,
  updateProductHandler,
  deleteProductHandler,
  seedProductsHandler,
  adminProductWorkspaceHandler,
  adminUpsertProductScopeHandler,
  adminClassCapacityHandler,
  superAdminAssignSchoolProductsHandler,
  importSubjectsFromProductHandler,
  getProductCurriculumHandler,
  resolveAbacusOttSubjectHandler,
} from '../controllers/productController.js';

const router = express.Router();

router.get('/', listProductsHandler);
router.post('/seed-defaults', seedProductsHandler);
router.post('/', createProductHandler);
router.patch('/:code', updateProductHandler);
router.delete('/:code', deleteProductHandler);
router.get('/:code/curriculum', getProductCurriculumHandler);
router.get('/:code/abacus-ott-subject', resolveAbacusOttSubjectHandler);
router.post('/:code/abacus-ott-subject', resolveAbacusOttSubjectHandler);
router.post('/:code/import-subjects', importSubjectsFromProductHandler);
router.post('/:code/provision-curriculum', importSubjectsFromProductHandler);

export const adminProductRouter = express.Router();
adminProductRouter.get('/workspace', adminProductWorkspaceHandler);
adminProductRouter.get('/capacity', adminClassCapacityHandler);
adminProductRouter.put('/:code/licenses', adminUpsertProductScopeHandler);
adminProductRouter.put('/:code/scope', adminUpsertProductScopeHandler);

export const superAdminProductRouter = express.Router();
superAdminProductRouter.put('/schools/:adminId/products', superAdminAssignSchoolProductsHandler);

export default router;
