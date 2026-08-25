/**
 * Enrich + rebuild institution metrics with teacher counts via adminId.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataPath = path.join(__dirname, '..', '..', 'reports', 'platform-intelligence-data.json');

await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 25000 });
const db = mongoose.connection.db;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const now = new Date();
const ist = new Date(now.getTime() + IST_OFFSET_MS);
const y = ist.getUTCFullYear();
const m = ist.getUTCMonth() + 1;
const d = ist.getUTCDate();
const pad = (n) => String(n).padStart(2, '0');
const monthKey = `${y}-${pad(m)}`;
const todayKey = `${y}-${pad(m)}-${pad(d)}`;
const startToday = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - IST_OFFSET_MS);
const startWeek = new Date(startToday.getTime() - 6 * 86400000);
const startMonth = new Date(Date.UTC(y, m - 1, 1, 0, 0, 0) - IST_OFFSET_MS);

const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

const schools = await db
  .collection('schools')
  .find({}, { projection: { name: 1, schoolCode: 1, isActive: 1 } })
  .toArray();

const admins = await db
  .collection('users')
  .find({ role: 'admin' }, { projection: { _id: 1, schoolId: 1, lastLogin: 1 } })
  .toArray();

const adminToSchool = new Map();
const schoolAdminLogin = new Map();
for (const a of admins) {
  if (!a.schoolId) continue;
  const sid = String(a.schoolId);
  adminToSchool.set(String(a._id), sid);
  const prev = schoolAdminLogin.get(sid) || { today: 0, month: 0, admins: 0 };
  prev.admins += 1;
  if (a.lastLogin && a.lastLogin >= startToday) prev.today += 1;
  if (a.lastLogin && a.lastLogin >= startMonth) prev.month += 1;
  schoolAdminLogin.set(sid, prev);
}

const teacherStats = await db
  .collection('teachers')
  .aggregate([
    {
      $group: {
        _id: '$adminId',
        teachers: { $sum: 1 },
        activeTeachers: { $sum: { $cond: [{ $ne: ['$isActive', false] }, 1, 0] } },
        loginToday: { $sum: { $cond: [{ $gte: ['$lastLogin', startToday] }, 1, 0] } },
        loginWeek: { $sum: { $cond: [{ $gte: ['$lastLogin', startWeek] }, 1, 0] } },
        loginMonth: { $sum: { $cond: [{ $gte: ['$lastLogin', startMonth] }, 1, 0] } },
      },
    },
  ])
  .toArray();

const teachersBySchool = new Map();
let teacherLoginToday = 0;
let teacherLoginWeek = 0;
let teacherLoginMonth = 0;
let totalTeachersActive = 0;
for (const row of teacherStats) {
  teacherLoginToday += row.loginToday || 0;
  teacherLoginWeek += row.loginWeek || 0;
  teacherLoginMonth += row.loginMonth || 0;
  totalTeachersActive += row.activeTeachers || 0;
  const schoolId = adminToSchool.get(String(row._id));
  if (!schoolId) continue;
  const prev = teachersBySchool.get(schoolId) || {
    teachers: 0,
    activeTeachers: 0,
    loginToday: 0,
    loginMonth: 0,
  };
  prev.teachers += row.teachers;
  prev.activeTeachers += row.activeTeachers;
  prev.loginToday += row.loginToday;
  prev.loginMonth += row.loginMonth;
  teachersBySchool.set(schoolId, prev);
}

const usersBySchool = await db
  .collection('users')
  .aggregate([
    { $match: { schoolId: { $exists: true, $ne: null } } },
    {
      $group: {
        _id: '$schoolId',
        total: { $sum: 1 },
        students: { $sum: { $cond: [{ $eq: ['$role', 'student'] }, 1, 0] } },
        admins: { $sum: { $cond: [{ $eq: ['$role', 'admin'] }, 1, 0] } },
        activeMonth: { $sum: { $cond: [{ $gte: ['$lastLogin', startMonth] }, 1, 0] } },
        activeToday: { $sum: { $cond: [{ $gte: ['$lastLogin', startToday] }, 1, 0] } },
      },
    },
  ])
  .toArray();
const usersSchoolMap = Object.fromEntries(usersBySchool.map((r) => [String(r._id), r]));

const schoolDownloads = await db
  .collection('ottdownloads')
  .aggregate([
    { $match: { monthKey } },
    {
      $group: {
        _id: '$schoolId',
        downloads: { $sum: 1 },
        bytes: { $sum: '$bytes' },
        users: { $addToSet: '$userId' },
      },
    },
  ])
  .toArray();
const dlMap = Object.fromEntries(schoolDownloads.map((r) => [String(r._id), r]));

const schoolWatch = await db
  .collection('ottdailyactivities')
  .aggregate([
    { $match: { dayKey: { $regex: `^${monthKey}` } } },
    {
      $group: {
        _id: '$schoolId',
        watchSeconds: { $sum: '$watchSeconds' },
        users: { $addToSet: '$userId' },
      },
    },
  ])
  .toArray();
const watchMap = Object.fromEntries(schoolWatch.map((r) => [String(r._id), r]));

const examBySchool = await db
  .collection('examresults')
  .aggregate([
    { $match: { createdAt: { $gte: startMonth } } },
    {
      $lookup: {
        from: 'users',
        localField: 'adminId',
        foreignField: '_id',
        as: 'admin',
      },
    },
    { $unwind: { path: '$admin', preserveNullAndEmptyArrays: true } },
    {
      $group: {
        _id: '$admin.schoolId',
        attempts: { $sum: 1 },
        users: { $addToSet: '$userId' },
      },
    },
  ])
  .toArray();
const examMap = Object.fromEntries(
  examBySchool.filter((r) => r._id).map((r) => [String(r._id), r]),
);

const bytesToGB = (b) => Math.round(((b || 0) / 1024 ** 3) * 1000) / 1000;
const secToHours = (s) => Math.round(((s || 0) / 3600) * 100) / 100;

const rows = schools.map((s) => {
  const id = String(s._id);
  const u = usersSchoolMap[id] || {
    total: 0,
    students: 0,
    admins: 0,
    activeMonth: 0,
    activeToday: 0,
  };
  const t = teachersBySchool.get(id) || {
    teachers: 0,
    activeTeachers: 0,
    loginToday: 0,
    loginMonth: 0,
  };
  const dl = dlMap[id];
  const w = watchMap[id];
  const ex = examMap[id];
  const users = (u.total || 0) + (t.teachers || 0);
  const activeUsersMonth = (u.activeMonth || 0) + (t.loginMonth || 0);
  const activeUsersToday = (u.activeToday || 0) + (t.loginToday || 0);
  const downloadsMonth = dl?.downloads || 0;
  const downloadGbMonth = bytesToGB(dl?.bytes);
  const watchHoursMonth = secToHours(w?.watchSeconds);
  const ottActiveUsersMonth = w?.users?.length || 0;
  const examAttemptsMonth = ex?.attempts || 0;
  const engagementScore =
    downloadsMonth +
    Math.round(watchHoursMonth * 10) +
    ottActiveUsersMonth * 5 +
    activeUsersMonth +
    examAttemptsMonth * 2;

  return {
    name: s.name || 'Institution',
    code: s.schoolCode || '',
    users,
    students: u.students || 0,
    teachers: t.teachers || 0,
    administrators: u.admins || 0,
    activeUsersMonth,
    activeUsersToday,
    downloadsMonth,
    downloadGbMonth,
    watchHoursMonth,
    ottActiveUsersMonth,
    examAttemptsMonth,
    engagementScore,
  };
});

rows.sort(
  (a, b) =>
    b.engagementScore - a.engagementScore ||
    b.downloadsMonth - a.downloadsMonth ||
    b.users - a.users,
);

const activeThisMonth = rows.filter(
  (r) =>
    r.activeUsersMonth > 0 ||
    r.downloadsMonth > 0 ||
    r.watchHoursMonth > 0 ||
    r.examAttemptsMonth > 0,
).length;

const totalTeachers = await db.collection('teachers').countDocuments({});
const newTeachersToday = await db.collection('teachers').countDocuments({
  createdAt: { $gte: startToday },
});
const newTeachersWeek = await db.collection('teachers').countDocuments({
  createdAt: { $gte: startWeek },
});
const newTeachersMonth = await db.collection('teachers').countDocuments({
  createdAt: { $gte: startMonth },
});

data.executive.teachers = totalTeachers;
data.executive.teachersActive = totalTeachersActive;
data.executive.totalRegisteredPeople = data.executive.totalRegisteredUsers + totalTeachers;

data.audience.teacherLoginToday = teacherLoginToday;
data.audience.teacherLoginWeek = teacherLoginWeek;
data.audience.teacherLoginMonth = teacherLoginMonth;
data.audience.combinedLoginToday = data.audience.loginDau + teacherLoginToday;
data.audience.combinedLoginWeek = data.audience.loginWau + teacherLoginWeek;
data.audience.combinedLoginMonth = data.audience.loginMau + teacherLoginMonth;
data.audience.newTeachersToday = newTeachersToday;
data.audience.newTeachersWeek = newTeachersWeek;
data.audience.newTeachersMonth = newTeachersMonth;
data.audience.newAccountsToday = data.audience.newUsersToday + newTeachersToday;
data.audience.newAccountsWeek = data.audience.newUsersWeek + newTeachersWeek;
data.audience.newAccountsMonth = data.audience.newUsersMonth + newTeachersMonth;

data.institutions = {
  total: schools.length,
  activeThisMonth,
  rows: rows.map(({ engagementScore, ...rest }) => rest),
};

data.engagement.activeInstitutionsMonth = activeThisMonth;
data.engagement.mostActiveInstitutions = rows
  .filter((r) => r.engagementScore > 0)
  .slice(0, 25)
  .map(({ engagementScore, ...rest }) => rest);
data.engagement.combinedActiveUsersTodayLogin = data.audience.combinedLoginToday;

data.mediaDelivery.trafficByInstitutionMonth = rows
  .filter((r) => r.downloadsMonth > 0 || r.watchHoursMonth > 0)
  .slice(0, 25)
  .map((r) => ({
    name: r.name,
    downloadGb: r.downloadGbMonth,
    downloads: r.downloadsMonth,
    watchHours: r.watchHoursMonth,
  }));

data.meta.enrichedAtIst = `${todayKey} ${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())} IST`;

fs.writeFileSync(dataPath, JSON.stringify(data, null, 2));
console.log(
  JSON.stringify(
    {
      people: data.executive.totalRegisteredPeople,
      teachers: totalTeachers,
      teacherLoginToday,
      combinedToday: data.audience.combinedLoginToday,
      activeInst: activeThisMonth,
      top: data.engagement.mostActiveInstitutions.slice(0, 5).map((r) => ({
        name: r.name,
        teachers: r.teachers,
        downloads: r.downloadsMonth,
        gb: r.downloadGbMonth,
      })),
    },
    null,
    2,
  ),
);

await mongoose.disconnect();
