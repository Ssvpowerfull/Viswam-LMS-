import Exam from '../models/Exam.js';
import User from '../models/User.js';
import School from '../models/School.js';
import Product from '../models/Product.js';
import PushDevice from '../models/PushDevice.js';
import { normalizeProductCode } from '../constants/products.js';
import { productCodesMatchCatalog } from '../utils/productCatalogMatch.js';
import { sendExpoPushMessages } from './pushNotificationService.js';
import { audienceModeOf, studentMatchesExamAudience } from '../utils/examAudience.js';

function studentMatchesExam(student, exam, openAccess) {
  const classes = (exam.assignedClasses || []).map((c) => String(c).trim().toLowerCase()).filter(Boolean);
  const studentClass = String(student.classNumber || '').trim().toLowerCase();
  if (classes.length && studentClass && !classes.includes(studentClass)) return false;

  const code = normalizeProductCode(exam.productCode);
  if (!code || openAccess) return true;

  const licensed = normalizeProductCode(student.licensedProductCode);
  if (licensed && productCodesMatchCatalog(licensed, code)) return true;
  const extras = Array.isArray(student.productCodes) ? student.productCodes : [];
  if (extras.some((item) => productCodesMatchCatalog(item, code))) return true;
  const rows = Array.isArray(student.studentProductAssignments) ? student.studentProductAssignments : [];
  return rows.some((row) => productCodesMatchCatalog(row?.productCode, code));
}

async function pushExamNotice(exam, kind) {
  const devices = await PushDevice.find({ role: 'student' }).select('userId expoPushToken').lean();
  if (!devices.length) return { sent: 0 };

  const userIds = [...new Set(devices.map((d) => String(d.userId)))];
  const students = await User.find({
    _id: { $in: userIds },
    role: 'student',
    isActive: { $ne: false },
  })
    .select('_id classNumber licensedProductCode productCodes studentProductAssignments assignedAdmin')
    .lean();

  const mode = audienceModeOf(exam);
  const placeByAdmin = new Map();
  if (mode === 'state' || mode === 'zone' || mode === 'schools') {
    const adminIds = [...new Set(students.map((student) => student.assignedAdmin).filter(Boolean))];
    if (adminIds.length) {
      const schools = await School.find({ adminUserId: { $in: adminIds } })
        .select('adminUserId schoolDetails')
        .lean();
      for (const school of schools) {
        placeByAdmin.set(String(school.adminUserId), {
          state: school.schoolDetails?.state || '',
          zone: school.schoolDetails?.area || '',
          district: school.schoolDetails?.district || '',
        });
      }
    }
  }

  const product = exam.productCode
    ? await Product.findOne({ code: normalizeProductCode(exam.productCode), isActive: { $ne: false } })
        .select('openAccess name')
        .lean()
    : null;
  const openAccess = Boolean(product?.openAccess);
  const allowed = new Set(
    students.filter((student) => {
      if (!studentMatchesExam(student, exam, openAccess)) return false;
      const place = placeByAdmin.get(String(student.assignedAdmin || '')) || {};
      return studentMatchesExamAudience(exam, {
        adminId: student.assignedAdmin,
        state: place.state,
        zone: place.zone,
        district: place.district,
      });
    }).map((student) => String(student._id)),
  );
  if (!allowed.size) return { sent: 0 };

  const when = new Date(exam.startDate);
  const clock = Number.isNaN(when.getTime())
    ? ''
    : when.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const programme = product?.name || exam.productCode || 'your programme';
  const title = kind === 'start' ? 'Your exam is starting' : 'Exam tomorrow';
  const body = kind === 'start'
    ? `${exam.title} (${programme}) is open now.`
    : `${exam.title} (${programme}) starts ${clock}.`;

  const messages = devices
    .filter((device) => allowed.has(String(device.userId)))
    .map((device) => ({
      to: device.expoPushToken,
      sound: 'default',
      title,
      body,
      data: { type: 'exam', examId: String(exam._id), productCode: exam.productCode || '' },
      priority: 'high',
      channelId: 'exams',
    }));

  return sendExpoPushMessages(messages);
}

/** One day before the start time, and again when the exam opens. */
export async function sendDueExamReminders() {
  const now = Date.now();
  const exams = await Exam.find({
    isActive: { $ne: false },
    startDate: {
      $gte: new Date(now - 20 * 60 * 1000),
      $lte: new Date(now + 25 * 60 * 60 * 1000),
    },
  })
    .select('title productCode assignedClasses startDate dayBeforeNotifiedAt startNotifiedAt')
    .lean();

  for (const exam of exams) {
    const start = new Date(exam.startDate).getTime();
    if (!Number.isFinite(start)) continue;
    const until = start - now;
    const dayBefore = !exam.dayBeforeNotifiedAt && until <= 25 * 60 * 60 * 1000 && until >= 23 * 60 * 60 * 1000;
    const atStart = !exam.startNotifiedAt && until <= 60 * 1000 && until >= -15 * 60 * 1000;
    if (!dayBefore && !atStart) continue;

    const flag = dayBefore ? 'dayBeforeNotifiedAt' : 'startNotifiedAt';
    const claimed = await Exam.findOneAndUpdate(
      { _id: exam._id, [flag]: null },
      { $set: { [flag]: new Date() } },
      { new: false },
    );
    if (!claimed) continue;

    try {
      const result = await pushExamNotice(exam, dayBefore ? 'day_before' : 'start');
      console.log('[EXAM REMINDER]', String(exam._id), dayBefore ? 'day_before' : 'start', result?.sent ?? 0);
    } catch (err) {
      console.warn('[EXAM REMINDER] send failed:', err?.message || err);
    }
  }
}
