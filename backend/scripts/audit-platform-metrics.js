import 'dotenv/config';
import mongoose from 'mongoose';

function istDayBounds(d = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const [y, m, day] = fmt.format(d).split('-').map(Number);
  // IST midnight as UTC: subtract 5.5h from that calendar day UTC midnight equivalent
  const start = new Date(Date.UTC(y, m - 1, day, 0, 0, 0) - 5.5 * 3600 * 1000);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return { start, end, y, m, day };
}

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  const db = mongoose.connection.db;
  const users = db.collection('users');
  const schools = db.collection('schools');
  const ottDaily = db.collection('ottdailyactivities');
  const ottWatch = db.collection('ottwatchprogresses');
  const ottDl = db.collection('ottdownloads');
  const exams = db.collection('exams');
  const examResults = db.collection('examresults');
  const presence = db.collection('platformpresencesessions');
  const playback = db.collection('platformplaybacksessions');

  const { start: todayStart } = istDayBounds();
  const weekStart = new Date(todayStart.getTime() - 6 * 86400000);
  const monthStart = (() => {
    const { y, m } = istDayBounds();
    return new Date(Date.UTC(y, m - 1, 1, 0, 0, 0) - 5.5 * 3600 * 1000);
  })();

  const active = { isActive: { $ne: false } };
  const byRole = (role) => users.countDocuments({ role, ...active });

  const colNames = (await db.listCollections().toArray()).map((c) => c.name);
  const has = (n) => colNames.includes(n);

  const out = {
    reportingTimezone: 'Asia/Kolkata (IST)',
    inclusionPolicy:
      'Counts include isActive!=false users. Disabled (isActive:false) excluded. Soft-deleted not used on User.',
    users: {
      totalRegisteredActive: await users.countDocuments(active),
      students: await byRole('student'),
      teachers: await byRole('teacher'),
      schoolAdministrators: await byRole('admin'),
      platformAdministrators: await byRole('super-admin'),
      disabledExcluded: await users.countDocuments({ isActive: false }),
      newToday: await users.countDocuments({ ...active, createdAt: { $gte: todayStart } }),
      newThisWeek: await users.countDocuments({ ...active, createdAt: { $gte: weekStart } }),
      newThisMonth: await users.countDocuments({ ...active, createdAt: { $gte: monthStart } }),
      dauByLastLogin: await users.countDocuments({ ...active, lastLogin: { $gte: todayStart } }),
      wauByLastLogin: await users.countDocuments({ ...active, lastLogin: { $gte: weekStart } }),
      mauByLastLogin: await users.countDocuments({ ...active, lastLogin: { $gte: monthStart } }),
    },
    institutions: {
      total: await schools.countDocuments({}),
      active: await schools.countDocuments({ isActive: { $ne: false } }),
      inactive: await schools.countDocuments({ isActive: false }),
    },
    collectionsPresent: {
      ottdailyactivities: has('ottdailyactivities'),
      ottwatchprogresses: has('ottwatchprogresses'),
      ottdownloads: has('ottdownloads'),
      platformpresencesessions: has('platformpresencesessions'),
      platformplaybacksessions: has('platformplaybacksessions'),
    },
    ott: {},
    exams: {
      totalExams: has('exams') ? await exams.countDocuments({}) : 0,
      totalResults: has('examresults') ? await examResults.countDocuments({}) : 0,
    },
    presenceDocs: has('platformpresencesessions') ? await presence.countDocuments({}) : 0,
    playbackDocs: has('platformplaybacksessions') ? await playback.countDocuments({}) : 0,
  };

  if (has('ottdailyactivities')) {
    out.ott.dailyActivityRows = await ottDaily.countDocuments({});
  }
  if (has('ottwatchprogresses')) {
    out.ott.watchProgressRows = await ottWatch.countDocuments({});
    const agg = await ottWatch
      .aggregate([
        {
          $group: {
            _id: null,
            totalWatchSeconds: { $sum: { $ifNull: ['$watchTimeSeconds', 0] } },
            completed: { $sum: { $cond: ['$completed', 1, 0] } },
            rows: { $sum: 1 },
          },
        },
      ])
      .toArray();
    out.ott.watchAggregate = agg[0] || null;
  }
  if (has('ottdownloads')) {
    out.ott.downloadRows = await ottDl.countDocuments({});
    const agg = await ottDl
      .aggregate([
        {
          $group: {
            _id: null,
            totalBytes: { $sum: { $ifNull: ['$bytes', 0] } },
            rows: { $sum: 1 },
          },
        },
      ])
      .toArray();
    out.ott.downloadAggregate = agg[0] || null;
  }

  console.log(JSON.stringify(out, null, 2));
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
