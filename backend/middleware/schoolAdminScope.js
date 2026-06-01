import mongoose from 'mongoose';

/** Super-admin school workspace: scope all handlers to the target school admin. */
export const injectSchoolAdminScope = (req, res, next) => {
  const adminId = req.params.adminId;
  if (!adminId || !mongoose.Types.ObjectId.isValid(String(adminId))) {
    return res.status(400).json({ success: false, message: 'Invalid school id' });
  }
  req.adminId = String(adminId);
  next();
};

export const addSchoolAdminIdToBody = (req, res, next) => {
  if (req.adminId) {
    req.body.adminId = req.adminId;
  }
  next();
};
