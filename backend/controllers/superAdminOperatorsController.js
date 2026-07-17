import {
  createSuperAdminOperator,
  deleteSuperAdminOperator,
  listSuperAdminOperators,
  resetSuperAdminOperatorPassword,
  updateSuperAdminOperator,
  SUPER_ADMIN_MODULE_IDS,
} from '../services/superAdminOperatorService.js';
import { superAdminHasFullAccess } from '../utils/superAdminModules.js';

function actorFromReq(req) {
  return {
    id: req.user?.userId || req.user?.id,
    username: req.user?.username || req.user?.email || 'Super Admin',
    fullName: req.user?.fullName || 'Super Admin',
  };
}

function requireOwner(req, res) {
  if (!superAdminHasFullAccess(req.user)) {
    res.status(403).json({
      success: false,
      message: 'Only the platform owner can manage super admin accounts',
    });
    return false;
  }
  return true;
}

export async function listSuperAdminOperatorsHandler(req, res) {
  try {
    if (!requireOwner(req, res)) return;
    const data = await listSuperAdminOperators();
    res.json({
      success: true,
      data: { operators: data, moduleIds: SUPER_ADMIN_MODULE_IDS },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message || 'Failed to list operators' });
  }
}

export async function createSuperAdminOperatorHandler(req, res) {
  try {
    if (!requireOwner(req, res)) return;
    const data = await createSuperAdminOperator(actorFromReq(req), req.body);
    res.status(201).json({ success: true, data, message: 'Super admin created' });
  } catch (error) {
    res.status(error.status || 500).json({
      success: false,
      message: error.message || 'Failed to create super admin',
    });
  }
}

export async function updateSuperAdminOperatorHandler(req, res) {
  try {
    if (!requireOwner(req, res)) return;
    const data = await updateSuperAdminOperator(req.params.id, req.body);
    res.json({ success: true, data, message: 'Super admin updated' });
  } catch (error) {
    res.status(error.status || 500).json({
      success: false,
      message: error.message || 'Failed to update super admin',
    });
  }
}

export async function resetSuperAdminOperatorPasswordHandler(req, res) {
  try {
    if (!requireOwner(req, res)) return;
    const data = await resetSuperAdminOperatorPassword(req.params.id, req.body?.password);
    res.json({ success: true, data, message: 'Password reset' });
  } catch (error) {
    res.status(error.status || 500).json({
      success: false,
      message: error.message || 'Failed to reset password',
    });
  }
}

export async function deleteSuperAdminOperatorHandler(req, res) {
  try {
    if (!requireOwner(req, res)) return;
    const data = await deleteSuperAdminOperator(req.params.id, actorFromReq(req).id);
    res.json({ success: true, data, message: 'Super admin deleted' });
  } catch (error) {
    res.status(error.status || 500).json({
      success: false,
      message: error.message || 'Failed to delete super admin',
    });
  }
}
