import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import { superAdminBootstrapCredentials } from '../constants/superAdminConstants.js';
import {
  SUPER_ADMIN_MODULE_IDS,
  normalizeSuperAdminModules,
} from '../utils/superAdminModules.js';
import {
  normalizeLoginId,
  buildAccountLookupFilter,
  normalizeOptionalContactEmail,
  ensureUserOptionalEmailIndex,
} from '../utils/loginIdentity.js';

export function formatSuperAdminOperator(user) {
  const row = user?.toObject?.() || user;
  return {
    id: String(row._id),
    username: row.username,
    fullName: row.fullName,
    isActive: row.isActive !== false,
    isSuperAdminOwner: !!row.isSuperAdminOwner,
    superAdminModules: row.superAdminModules || null,
    createdBySuperAdminUsername: row.createdBySuperAdminUsername || null,
    lastLogin: row.lastLogin || null,
    createdAt: row.createdAt || null,
  };
}

export async function ensurePrimarySuperAdminUsers() {
  await ensureUserOptionalEmailIndex(User);

  for (const cred of superAdminBootstrapCredentials()) {
    const username = normalizeLoginId(cred.username || cred.email);
    if (!username) continue;
    const lookup = buildAccountLookupFilter(username);
    let user = lookup ? await User.findOne(lookup) : null;
    const password = String(cred.password || '');
    if (!user) {
      const contactEmail = normalizeOptionalContactEmail(cred.email);
      user = new User({
        username,
        fullName: cred.fullName || 'Super Admin',
        password: await bcrypt.hash(password, 12),
        role: 'super-admin',
        isActive: true,
        isSuperAdminOwner: true,
        superAdminModules: undefined,
        ...(contactEmail ? { email: contactEmail } : {}),
      });
      try {
        await user.save();
      } catch (err) {
        if (err?.code !== 11000) throw err;
        user = lookup ? await User.findOne(lookup) : null;
        if (!user) throw err;
      }
      continue;
    }
    if (user.role !== 'super-admin') continue;
    if (!user.isSuperAdminOwner) {
      user.isSuperAdminOwner = true;
      await user.save();
    }
  }
}

export async function listSuperAdminOperators() {
  const rows = await User.find({ role: 'super-admin' })
    .select(
      'username fullName isActive isSuperAdminOwner superAdminModules createdBySuperAdminUsername lastLogin createdAt',
    )
    .sort({ isSuperAdminOwner: -1, createdAt: 1 })
    .lean();
  return rows.map(formatSuperAdminOperator);
}

export async function createSuperAdminOperator(actor, payload) {
  const username = normalizeLoginId(payload?.username);
  const fullName = String(payload?.fullName || payload?.name || username || '').trim();
  const password = String(payload?.password || '').trim();
  const modules = normalizeSuperAdminModules(payload?.superAdminModules || payload?.modules);

  if (!username || username.length < 3) {
    throw Object.assign(new Error('Username is required (min 3 characters)'), { status: 400 });
  }
  if (!password || password.length < 6) {
    throw Object.assign(new Error('Password must be at least 6 characters'), { status: 400 });
  }
  if (!modules?.length) {
    throw Object.assign(new Error('Select at least one module'), { status: 400 });
  }

  const lookup = buildAccountLookupFilter(username);
  if (lookup && (await User.findOne(lookup))) {
    throw Object.assign(new Error('Username already exists'), { status: 409 });
  }

  const user = new User({
    username,
    fullName: fullName || username,
    password: await bcrypt.hash(password, 12),
    role: 'super-admin',
    isActive: true,
    isSuperAdminOwner: false,
    superAdminModules: modules,
    createdBySuperAdminId: actor?.id,
    createdBySuperAdminUsername: actor?.username || 'Super Admin',
  });
  await user.save();
  return formatSuperAdminOperator(user);
}

export async function updateSuperAdminOperator(id, payload) {
  const user = await User.findOne({ _id: id, role: 'super-admin' });
  if (!user) {
    throw Object.assign(new Error('Super admin not found'), { status: 404 });
  }
  if (user.isSuperAdminOwner && payload?.isActive === false) {
    throw Object.assign(new Error('Cannot deactivate the platform owner account'), { status: 400 });
  }
  if (payload?.fullName) user.fullName = String(payload.fullName).trim();
  if (typeof payload?.isActive === 'boolean') user.isActive = payload.isActive;
  if (payload?.superAdminModules || payload?.modules) {
    if (user.isSuperAdminOwner) {
      throw Object.assign(new Error('Owner account always has full module access'), { status: 400 });
    }
    const modules = normalizeSuperAdminModules(payload.superAdminModules || payload.modules);
    if (!modules?.length) {
      throw Object.assign(new Error('Select at least one module'), { status: 400 });
    }
    user.superAdminModules = modules;
  }
  await user.save();
  return formatSuperAdminOperator(user);
}

export async function resetSuperAdminOperatorPassword(id, password) {
  const plain = String(password || '').trim();
  if (plain.length < 6) {
    throw Object.assign(new Error('Password must be at least 6 characters'), { status: 400 });
  }
  const user = await User.findOne({ _id: id, role: 'super-admin' });
  if (!user) {
    throw Object.assign(new Error('Super admin not found'), { status: 404 });
  }
  user.password = await bcrypt.hash(plain, 12);
  await user.save();
  return { id: String(user._id), username: user.username };
}

export async function deleteSuperAdminOperator(id, actorId) {
  const user = await User.findOne({ _id: id, role: 'super-admin' });
  if (!user) {
    throw Object.assign(new Error('Super admin not found'), { status: 404 });
  }
  if (user.isSuperAdminOwner) {
    throw Object.assign(new Error('Cannot delete the platform owner account'), { status: 400 });
  }
  if (actorId && String(user._id) === String(actorId)) {
    throw Object.assign(new Error('You cannot delete your own account'), { status: 400 });
  }
  const username = user.username;
  await User.deleteOne({ _id: user._id });
  return { id: String(user._id), username };
}

export { SUPER_ADMIN_MODULE_IDS };
