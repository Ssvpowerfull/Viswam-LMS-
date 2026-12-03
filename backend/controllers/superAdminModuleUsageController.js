import mongoose from 'mongoose';
import { usagePlatformSeconds } from '../utils/moduleUsagePlatform.js';
import ModuleDailyUsage from '../models/ModuleDailyUsage.js';
import ModuleUsageSession from '../models/ModuleUsageSession.js';
import { LMS_MODULES, getModuleName, isTrackableModuleId, expandModuleIdFilter } from '../constants/moduleRegistry.js';
import { DEFAULT_MODULE_USAGE_TIMEZONE } from '../constants/moduleUsage.js';
import { buildModuleRow } from '../services/moduleUsageService.js';
import { formatDuration, normalizeTimezone, resolveDayRange } from '../utils/moduleUsageTime.js';

const REPORTABLE_ROLES = ['student', 'teacher', 'admin', 'super-admin'];
const MAX_USER_ROWS = 500;

function toObjectId(value) {
  const str = String(value || '').trim();
  return mongoose.Types.ObjectId.isValid(str) ? new mongoose.Types.ObjectId(str) : null;
}

function fail(res, err, fallbackMessage) {
  const status = Number(err?.statusCode) || 500;
  if (status >= 500) console.error('[super-admin module-usage]', err);
  return res.status(status).json({ success: false, message: err?.message || fallbackMessage });
}

async function schoolActivityClause(schoolId) {
  const { adminIdsForSchool } = await import('../utils/accountSchool.js');
  const { adminIds } = await adminIdsForSchool(schoolId);
  if (!adminIds.length) return { schoolId };
  return {
    $or: [
      { schoolId },
      { adminId: { $in: adminIds }, schoolId: null },
    ],
  };
}

/**
 * Build the `$match` for a report request.
 *
 * Filters are read from the query string, but every one of them only ever
 * narrows the super-admin's own platform-wide scope — it can never widen it.
 * A school filter also includes activity saved before the user had a schoolId,
 * as long as it was tied to that school's admin.
 */
async function buildMatch(query, timezone) {
  const range = resolveDayRange(query?.from, query?.to, timezone);
  const match = { dayKey: { $gte: range.from, $lte: range.to } };

  const schoolId = toObjectId(query?.schoolId);
  if (schoolId) {
    match.$and = [await schoolActivityClause(schoolId)];
  }

  const adminId = toObjectId(query?.adminId);
  if (adminId) match.adminId = adminId;

  const role = String(query?.role || '').trim();
  if (role && role !== 'all') {
    if (!REPORTABLE_ROLES.includes(role)) {
      const err = new Error(`Unsupported role filter: ${role}`);
      err.statusCode = 400;
      throw err;
    }
    match.userRole = role;
  }

  const moduleId = String(query?.moduleId || '').trim();
  if (moduleId && moduleId !== 'all') {
    // "Abacus" includes legacy hub time + digital/physical practice modules.
    const expanded = expandModuleIdFilter(moduleId);
    if (!expanded || expanded.some((id) => !isTrackableModuleId(id))) {
      const err = new Error(`Unknown moduleId: ${moduleId}`);
      err.statusCode = 400;
      throw err;
    }
    match.moduleId = expanded.length === 1 ? expanded[0] : { $in: expanded };
  }

  const userId = toObjectId(query?.userId);
  if (userId) match.userId = userId;

  return { match, range };
}

async function moduleTotals(match) {
  const rows = await ModuleDailyUsage.aggregate([
    { $match: match },
    {
      $group: {
        _id: '$moduleId',
        moduleName: { $last: '$moduleName' },
        totalActiveSeconds: { $sum: '$totalActiveSeconds' },
        mobileSeconds: { $sum: '$platformSeconds.mobile' },
        desktopSeconds: { $sum: '$platformSeconds.desktop' },
        webSeconds: { $sum: '$platformSeconds.web' },
        sessionCount: { $sum: '$sessionCount' },
        activeUsers: { $addToSet: '$userId' },
      },
    },
    { $sort: { totalActiveSeconds: -1 } },
  ]);

  const total = rows.reduce((sum, r) => sum + (Number(r.totalActiveSeconds) || 0), 0);
  return {
    total,
    modules: rows.map((r) => ({
      ...buildModuleRow(
        {
          moduleId: r._id,
          moduleName: r.moduleName,
          totalActiveSeconds: r.totalActiveSeconds,
          sessionCount: r.sessionCount,
        },
        total,
      ),
      activeUsers: (r.activeUsers || []).length,
      platformSeconds: usagePlatformSeconds(r),
    })),
  };
}

/**
 * GET /api/super-admin/module-usage/summary
 *
 * Totals, active users, average per active user, most-used module, and the
 * per-module breakdown that drives the "Abacus 3h 00m" primary summary.
 */
export async function superAdminModuleUsageSummaryHandler(req, res) {
  try {
    const timezone = normalizeTimezone(req.query?.timezone || DEFAULT_MODULE_USAGE_TIMEZONE);
    const { match, range } = await buildMatch(req.query, timezone);

    const [modulesResult, userAgg] = await Promise.all([
      moduleTotals(match),
      ModuleDailyUsage.aggregate([
        { $match: match },
        { $group: { _id: '$userId', seconds: { $sum: '$totalActiveSeconds' } } },
        { $match: { seconds: { $gt: 0 } } },
        { $count: 'activeUsers' },
      ]),
    ]);

    const activeUsers = Number(userAgg?.[0]?.activeUsers) || 0;
    const totalActiveSeconds = modulesResult.total;
    const avgSecondsPerActiveUser = activeUsers > 0 ? Math.round(totalActiveSeconds / activeUsers) : 0;

    return res.json({
      success: true,
      data: {
        from: range.from,
        to: range.to,
        timezone,
        totalActiveSeconds,
        totalActiveMinutes: Math.round(totalActiveSeconds / 60),
        formattedDuration: formatDuration(totalActiveSeconds),
        activeUsers,
        avgSecondsPerActiveUser,
        avgFormattedDurationPerActiveUser: formatDuration(avgSecondsPerActiveUser),
        mostUsedModule: modulesResult.modules[0] || null,
        modules: modulesResult.modules,
        availableModules: [
          { moduleId: 'abacus', moduleName: 'Abacus (all practice)' },
          ...LMS_MODULES.filter((m) => m.id !== 'abacus').map((m) => ({
            moduleId: m.id,
            moduleName: m.name,
          })),
        ],
      },
    });
  } catch (err) {
    return fail(res, err, 'Could not load module usage summary');
  }
}

/**
 * GET /api/super-admin/module-usage/users
 *
 * One row per user (optionally per module when `moduleId` is set), for the
 * module -> users drill-down. `search` filters by name / username / email.
 */
export async function superAdminModuleUsageUsersHandler(req, res) {
  try {
    const timezone = normalizeTimezone(req.query?.timezone || DEFAULT_MODULE_USAGE_TIMEZONE);
    const { match, range } = await buildMatch(req.query, timezone);
    const limit = Math.min(MAX_USER_ROWS, Math.max(1, Number(req.query?.limit) || 100));
    const search = String(req.query?.search || '').trim();

    const pipeline = [
      { $match: match },
      {
        $group: {
          _id: '$userId',
          userRole: { $last: '$userRole' },
          schoolId: { $last: '$schoolId' },
          adminId: { $last: '$adminId' },
          totalActiveSeconds: { $sum: '$totalActiveSeconds' },
          mobileSeconds: { $sum: '$platformSeconds.mobile' },
          desktopSeconds: { $sum: '$platformSeconds.desktop' },
          webSeconds: { $sum: '$platformSeconds.web' },
          sessionCount: { $sum: '$sessionCount' },
          lastEndedAt: { $max: '$lastEndedAt' },
          modules: {
            $push: {
              moduleId: '$moduleId',
              moduleName: '$moduleName',
              totalActiveSeconds: '$totalActiveSeconds',
              sessionCount: '$sessionCount',
            },
          },
        },
      },
      { $sort: { totalActiveSeconds: -1 } },
      { $lookup: { from: 'users', localField: '_id', foreignField: '_id', as: 'user' } },
      { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
      { $lookup: { from: 'teachers', localField: '_id', foreignField: '_id', as: 'teacher' } },
      { $unwind: { path: '$teacher', preserveNullAndEmptyArrays: true } },
      { $lookup: { from: 'schools', localField: 'schoolId', foreignField: '_id', as: 'school' } },
      { $unwind: { path: '$school', preserveNullAndEmptyArrays: true } },
      { $lookup: { from: 'schools', localField: 'adminId', foreignField: 'adminUserId', as: 'schoolByAdmin' } },
    ];

    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      pipeline.push({
        $match: {
          $or: [
            { 'user.fullName': rx },
            { 'user.username': rx },
            { 'user.email': rx },
            { 'teacher.fullName': rx },
            { 'teacher.username': rx },
            { 'teacher.email': rx },
            { 'school.name': rx },
            { 'schoolByAdmin.name': rx },
          ],
        },
      });
    }

    pipeline.push({ $limit: limit });

    const rows = await ModuleDailyUsage.aggregate(pipeline);
    const totalActiveSeconds = rows.reduce((sum, r) => sum + (Number(r.totalActiveSeconds) || 0), 0);

    const users = rows.map((row) => {
      // Merge duplicate module rows produced by multi-day grouping.
      const byModule = new Map();
      for (const m of row.modules || []) {
        const prev = byModule.get(m.moduleId) || {
          moduleId: m.moduleId,
          moduleName: m.moduleName || getModuleName(m.moduleId),
          totalActiveSeconds: 0,
          sessionCount: 0,
        };
        prev.totalActiveSeconds += Number(m.totalActiveSeconds) || 0;
        prev.sessionCount += Number(m.sessionCount) || 0;
        byModule.set(m.moduleId, prev);
      }
      const seconds = Math.max(0, Math.round(Number(row.totalActiveSeconds) || 0));
      const modules = [...byModule.values()]
        .sort((a, b) => b.totalActiveSeconds - a.totalActiveSeconds)
        .map((m) => buildModuleRow(m, seconds));

      return {
        userId: String(row._id),
        fullName: row.user?.fullName || row.teacher?.fullName || '',
        username: row.user?.username || row.teacher?.username || '',
        email: row.user?.email || row.teacher?.email || '',
        userRole: row.userRole || row.user?.role || (row.teacher ? 'teacher' : ''),
        schoolId: row.schoolId ? String(row.schoolId) : (row.schoolByAdmin?.[0]?._id ? String(row.schoolByAdmin[0]._id) : ''),
        schoolName: row.school?.name || row.schoolByAdmin?.[0]?.name || row.user?.schoolName || row.teacher?.school || '',
        totalActiveSeconds: seconds,
        platformSeconds: usagePlatformSeconds(row),
        totalActiveMinutes: Math.round(seconds / 60),
        formattedDuration: formatDuration(seconds),
        sessionCount: Math.max(0, Number(row.sessionCount) || 0),
        lastActiveAt: row.lastEndedAt || null,
        mostUsedModule: modules[0] || null,
        modules,
      };
    });

    return res.json({
      success: true,
      data: {
        from: range.from,
        to: range.to,
        timezone,
        totalActiveSeconds,
        formattedDuration: formatDuration(totalActiveSeconds),
        count: users.length,
        limit,
        users,
      },
    });
  } catch (err) {
    return fail(res, err, 'Could not load module usage by user');
  }
}

/**
 * GET /api/super-admin/module-usage/users/:userId
 *
 * Per-day totals and the detailed session list for one user — the deepest
 * level of the module -> users -> sessions drill-down.
 */
export async function superAdminModuleUsageUserDetailHandler(req, res) {
  try {
    const timezone = normalizeTimezone(req.query?.timezone || DEFAULT_MODULE_USAGE_TIMEZONE);
    const userId = toObjectId(req.params?.userId);
    if (!userId) {
      return res.status(400).json({ success: false, message: 'Invalid user id' });
    }
    const { match, range } = await buildMatch({ ...req.query, userId: String(userId) }, timezone);

    const User = (await import('../models/User.js')).default;
    const Teacher = (await import('../models/Teacher.js')).default;
    const [user, teacher, modulesResult, days, sessions] = await Promise.all([
      User.findById(userId).select('fullName username email role schoolId schoolName').lean(),
      Teacher.findById(userId).select('fullName username email school adminId').lean(),
      moduleTotals(match),
      ModuleDailyUsage.aggregate([
        { $match: match },
        {
          $group: {
            _id: { dayKey: '$dayKey', moduleId: '$moduleId' },
            moduleName: { $last: '$moduleName' },
            totalActiveSeconds: { $sum: '$totalActiveSeconds' },
          mobileSeconds: { $sum: '$platformSeconds.mobile' },
          desktopSeconds: { $sum: '$platformSeconds.desktop' },
          webSeconds: { $sum: '$platformSeconds.web' },
            sessionCount: { $sum: '$sessionCount' },
          },
        },
        { $sort: { '_id.dayKey': -1, totalActiveSeconds: -1 } },
      ]),
      ModuleUsageSession.find({
        userId,
        dayKey: { $gte: range.from, $lte: range.to },
        ...(match.moduleId ? { moduleId: match.moduleId } : {}),
      })
        .sort({ startedAt: -1 })
        .limit(MAX_USER_ROWS)
        .lean(),
    ]);

    return res.json({
      success: true,
      data: {
        from: range.from,
        to: range.to,
        timezone,
        user: (user || teacher)
          ? {
              userId: String((user || teacher)._id),
              fullName: user?.fullName || teacher?.fullName || '',
              username: user?.username || teacher?.username || '',
              email: user?.email || teacher?.email || '',
              userRole: user?.role || (teacher ? 'teacher' : ''),
              schoolName: user?.schoolName || teacher?.school || '',
            }
          : null,
        totalActiveSeconds: modulesResult.total,
        formattedDuration: formatDuration(modulesResult.total),
        mostUsedModule: modulesResult.modules[0] || null,
        modules: modulesResult.modules,
        days: days.map((d) => ({
          dayKey: d._id.dayKey,
          moduleId: d._id.moduleId,
          moduleName: d.moduleName || getModuleName(d._id.moduleId),
          totalActiveSeconds: d.totalActiveSeconds,
          formattedDuration: formatDuration(d.totalActiveSeconds),
          sessionCount: d.sessionCount,
        })),
        sessions: sessions.map((s) => ({
          sessionId: String(s._id),
          clientPlatform: s.clientPlatform || 'unknown',
          moduleId: s.moduleId,
          moduleName: s.moduleName || getModuleName(s.moduleId),
          dayKey: s.dayKey,
          startedAt: s.startedAt,
          endedAt: s.endedAt,
          activeSeconds: Math.max(0, Number(s.activeSeconds) || 0),
          formattedDuration: formatDuration(s.activeSeconds),
          status: s.status,
          endReason: s.endReason,
          tabId: s.tabId || '',
          clientId: s.clientId || '',
        })),
      },
    });
  } catch (err) {
    return fail(res, err, 'Could not load module usage for this user');
  }
}

function csvEscape(value) {
  const s = String(value ?? '');
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * GET /api/super-admin/module-usage/export
 *
 * CSV of the current filter selection. `groupBy=module` (default) exports the
 * module summary; `groupBy=user` exports one row per user and module.
 */
export async function superAdminModuleUsageExportHandler(req, res) {
  try {
    const timezone = normalizeTimezone(req.query?.timezone || DEFAULT_MODULE_USAGE_TIMEZONE);
    const { match, range } = await buildMatch(req.query, timezone);
    const groupBy = String(req.query?.groupBy || 'module').trim();
    const lines = [];

    lines.push(['Viswam LMS — Module usage report'].map(csvEscape).join(','));
    lines.push(['Report period', range.from, range.to, timezone].map(csvEscape).join(','));
    lines.push(['Generated', new Date().toISOString()].map(csvEscape).join(','));
    lines.push('');

    if (groupBy === 'user') {
      const rows = await ModuleDailyUsage.aggregate([
        { $match: match },
        {
          $group: {
            _id: { userId: '$userId', moduleId: '$moduleId' },
            moduleName: { $last: '$moduleName' },
            userRole: { $last: '$userRole' },
            schoolId: { $last: '$schoolId' },
            totalActiveSeconds: { $sum: '$totalActiveSeconds' },
          mobileSeconds: { $sum: '$platformSeconds.mobile' },
          desktopSeconds: { $sum: '$platformSeconds.desktop' },
          webSeconds: { $sum: '$platformSeconds.web' },
            sessionCount: { $sum: '$sessionCount' },
          },
        },
        { $sort: { totalActiveSeconds: -1 } },
        { $limit: 20000 },
        { $lookup: { from: 'users', localField: '_id.userId', foreignField: '_id', as: 'user' } },
        { $unwind: { path: '$user', preserveNullAndEmptyArrays: true } },
        { $lookup: { from: 'teachers', localField: '_id.userId', foreignField: '_id', as: 'teacher' } },
        { $unwind: { path: '$teacher', preserveNullAndEmptyArrays: true } },
        { $lookup: { from: 'schools', localField: 'schoolId', foreignField: '_id', as: 'school' } },
        { $unwind: { path: '$school', preserveNullAndEmptyArrays: true } },
      ]);

      lines.push(
        [
          'Name',
          'Username',
          'Email',
          'Role',
          'School',
          'Module',
          'Active seconds',
          'Active minutes',
          'Duration',
          'Sessions', 'Mobile seconds', 'Desktop seconds', 'Web seconds', 'Unspecified seconds',
        ]
          .map(csvEscape)
          .join(','),
      );

      for (const r of rows) {
        lines.push(
          [
            r.user?.fullName || r.teacher?.fullName || '',
            r.user?.username || r.teacher?.username || '',
            r.user?.email || r.teacher?.email || '',
            r.userRole || r.user?.role || (r.teacher ? 'teacher' : ''),
            r.school?.name || r.user?.schoolName || r.teacher?.school || '',
            r.moduleName || getModuleName(r._id.moduleId),
            r.totalActiveSeconds,
            Math.round((Number(r.totalActiveSeconds) || 0) / 60),
            formatDuration(r.totalActiveSeconds),
            r.sessionCount,
            ...Object.values(usagePlatformSeconds(r)),
          ]
            .map(csvEscape)
            .join(','),
        );
      }
    } else {
      const { modules, total } = await moduleTotals(match);
      lines.push(
        ['Module', 'Active seconds', 'Active minutes', 'Duration', 'Sessions', 'Active users', '% of tracked time', 'Mobile seconds', 'Desktop seconds', 'Web seconds', 'Unspecified seconds']
          .map(csvEscape)
          .join(','),
      );
      for (const m of modules) {
        lines.push(
          [
            m.moduleName,
            m.totalActiveSeconds,
            m.totalActiveMinutes,
            m.formattedDuration,
            m.sessionCount,
            m.activeUsers,
            m.percentageOfTrackedTime,
            ...Object.values(m.platformSeconds),
          ]
            .map(csvEscape)
            .join(','),
        );
      }
      lines.push('');
      lines.push(
        ['Total', total, Math.round(total / 60), formatDuration(total), '', '', 100]
          .map(csvEscape)
          .join(','),
      );
    }

    const filename = `module-usage-${groupBy}-${range.from}-to-${range.to}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(`${lines.join('\n')}\n`);
  } catch (err) {
    return fail(res, err, 'Could not export module usage');
  }
}

/** GET /api/super-admin/module-usage/schools — school picker for the usage report. */
export async function superAdminModuleUsageSchoolsHandler(_req, res) {
  try {
    const School = (await import('../models/School.js')).default;
    const schools = await School.find({ isActive: { $ne: false } })
      .select('name schoolCode')
      .sort({ name: 1 })
      .lean();
    return res.json({
      success: true,
      data: {
        schools: schools.map((school) => ({
          schoolId: String(school._id),
          name: school.name || 'School',
          schoolCode: school.schoolCode || '',
        })),
      },
    });
  } catch (err) {
    return fail(res, err, 'Could not load schools');
  }
}
