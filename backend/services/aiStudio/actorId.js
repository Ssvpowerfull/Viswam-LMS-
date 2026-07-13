import { resolveActorObjectId } from '../studentLoginGenerator.js';

/** Mongo ObjectId fields for legacy super-admin login (`super-admin-001` → omit). */
export function mongoActorFields(userId) {
  const id = resolveActorObjectId(userId);
  if (!id) return {};
  return { createdBy: id, superAdminUserId: id };
}

export function mongoCreatedBy(userId) {
  const id = resolveActorObjectId(userId);
  return id ? { createdBy: id } : {};
}
