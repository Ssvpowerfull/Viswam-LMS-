import mongoose from 'mongoose';
import { resolveSchoolAndAdminByParamId } from '../services/schoolService.js';

/** Super-admin school workspace: scope all handlers to the target school admin. */
export const injectSchoolAdminScope = async (req, res, next) => {
  const paramId = req.params.adminId;
  if (!paramId || !mongoose.Types.ObjectId.isValid(String(paramId))) {
    return res.status(400).json({ success: false, message: 'Invalid school id' });
  }

  try {
    const { admin } = await resolveSchoolAndAdminByParamId(paramId);
    if (!admin?._id) {
      return res.status(404).json({
        success: false,
        message: 'School admin not found for this workspace',
      });
    }
    req.adminId = String(admin._id);
    next();
  } catch (err) {
    console.error('injectSchoolAdminScope:', err);
    res.status(500).json({ success: false, message: 'Failed to resolve school scope' });
  }
};

export const addSchoolAdminIdToBody = (req, res, next) => {
  if (req.adminId) {
    req.body.adminId = req.adminId;
  }
  next();
};
