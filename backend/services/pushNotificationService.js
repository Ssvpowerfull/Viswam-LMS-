import PushDevice from '../models/PushDevice.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import Class from '../models/Class.js';
import { isOttContentVisibleNow } from '../utils/ottPublishSchedule.js';
import { normalizeProductCode } from '../constants/products.js';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_TOKEN_RE = /^ExponentPushToken\[.+\]$/;

function isValidExpoPushToken(token) {
  return EXPO_TOKEN_RE.test(String(token || '').trim());
}

export async function registerPushDevice({
  userId,
  role,
  expoPushToken,
  platform = 'unknown',
  appVersion = '',
}) {
  const token = String(expoPushToken || '').trim();
  if (!userId || !role || !isValidExpoPushToken(token)) {
    throw new Error('Valid expoPushToken, userId, and role are required');
  }

  const doc = await PushDevice.findOneAndUpdate(
    { expoPushToken: token },
    {
      $set: {
        userId,
        role,
        platform: ['ios', 'android', 'web'].includes(platform) ? platform : 'unknown',
        appVersion: String(appVersion || '').slice(0, 40),
        lastSeenAt: new Date(),
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  return doc;
}

export async function unregisterPushDevice({ userId, expoPushToken }) {
  const token = String(expoPushToken || '').trim();
  if (!token) {
    if (userId) {
      await PushDevice.deleteMany({ userId });
      return { deleted: true };
    }
    return { deleted: false };
  }
  const filter = userId ? { userId, expoPushToken: token } : { expoPushToken: token };
  await PushDevice.deleteMany(filter);
  return { deleted: true };
}

/** Send Expo push messages (chunks of 100). */
export async function sendExpoPushMessages(messages) {
  const valid = (messages || []).filter(
    (m) => m?.to && isValidExpoPushToken(m.to) && m.title && m.body,
  );
  if (!valid.length) return { sent: 0, tickets: [] };

  const tickets = [];
  for (let i = 0; i < valid.length; i += 100) {
    const chunk = valid.slice(i, i + 100);
    try {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-Encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(chunk),
      });
      const json = await res.json().catch(() => ({}));
      const data = Array.isArray(json?.data) ? json.data : [];
      tickets.push(...data);

      // Drop dead tokens
      for (let j = 0; j < data.length; j++) {
        const ticket = data[j];
        if (ticket?.status === 'error' && ticket?.details?.error === 'DeviceNotRegistered') {
          const badToken = chunk[j]?.to;
          if (badToken) {
            void PushDevice.deleteMany({ expoPushToken: badToken });
          }
        }
      }
    } catch (err) {
      console.error('[PUSH] Expo send failed:', err?.message || err);
    }
  }
  return { sent: valid.length, tickets };
}

function studentHasProduct(student, productCode) {
  const want = normalizeProductCode(productCode);
  if (!want) return false;
  const licensed = normalizeProductCode(student.licensedProductCode);
  if (licensed && licensed === want) return true;
  const codes = (student.productCodes || []).map(normalizeProductCode).filter(Boolean);
  return codes.includes(want);
}

function teacherHasProduct(teacher, productCode) {
  const want = normalizeProductCode(productCode);
  if (!want) return false;
  const rows = teacher.productAssignments || [];
  return rows.some((row) => normalizeProductCode(row?.productCode) === want);
}

function classNumbersMatch(a, b) {
  const left = String(a ?? '').trim();
  const right = String(b ?? '').trim();
  if (!left || !right) return false;
  return left.toLowerCase() === right.toLowerCase();
}

/**
 * Notify licensed students, teachers, and school admins about new program
 * content (an OTT video or a learning-path video).
 * Fire-and-forget safe — never throws to callers.
 */
export async function notifyNewProgramContent(content) {
  try {
    if (!content || !['ott', 'learning_path'].includes(content.contentChannel)) {
      return { sent: 0 };
    }
    if (content.contentChannel === 'ott' && !isOttContentVisibleNow(content)) {
      console.log('[PUSH] Skip notify — not visible yet (publish schedule)', String(content._id));
      return { sent: 0, skipped: 'scheduled' };
    }

    const productCode = content.productCode || '';
    const normalizedProductCode = normalizeProductCode(productCode);
    const classNumber = content.classNumber || '';
    const title = String(content.title || 'New video').trim() || 'New video';

    const devices = await PushDevice.find({
      role: { $in: ['student', 'teacher', 'admin'] },
    })
      .select('userId role expoPushToken')
      .lean();

    if (!devices.length) return { sent: 0 };

    const studentIds = [
      ...new Set(devices.filter((d) => d.role === 'student').map((d) => String(d.userId))),
    ];
    const teacherIds = [
      ...new Set(devices.filter((d) => d.role === 'teacher').map((d) => String(d.userId))),
    ];
    const adminDeviceUserIds = [
      ...new Set(devices.filter((d) => d.role === 'admin').map((d) => String(d.userId))),
    ];

    const [students, teachers, licensedAdminIds] = await Promise.all([
      studentIds.length
        ? User.find({
            _id: { $in: studentIds },
            role: 'student',
            isActive: { $ne: false },
          })
            .select('_id classNumber licensedProductCode productCodes assignedClass')
            .lean()
        : [],
      teacherIds.length
        ? Teacher.find({
            _id: { $in: teacherIds },
            isActive: { $ne: false },
          })
            .select('_id productAssignments')
            .lean()
        : [],
      // School admins: notify every admin licensed for this product (whole school,
      // not scoped to one class — an admin oversees all classes under their license).
      adminDeviceUserIds.length && normalizedProductCode
        ? Class.find({ productCode: normalizedProductCode, isActive: { $ne: false } }).distinct(
            'assignedAdmin',
          )
        : [],
    ]);

    const allowedUserIds = new Set();

    for (const s of students) {
      if (!studentHasProduct(s, productCode)) continue;
      const studentClass =
        s.classNumber ||
        (typeof s.assignedClass === 'object' && s.assignedClass?.classNumber) ||
        '';
      if (classNumber && !classNumbersMatch(studentClass, classNumber)) continue;
      allowedUserIds.add(String(s._id));
    }

    for (const t of teachers) {
      if (!teacherHasProduct(t, productCode)) continue;
      allowedUserIds.add(String(t._id));
    }

    const licensedAdminIdSet = new Set(licensedAdminIds.map(String));
    for (const adminId of adminDeviceUserIds) {
      if (licensedAdminIdSet.has(adminId)) allowedUserIds.add(adminId);
    }

    if (!allowedUserIds.size) return { sent: 0 };

    const bodyParts = [];
    if (classNumber) bodyParts.push(`Class ${classNumber}`);
    if (productCode) bodyParts.push(productCode);
    const subtitle = bodyParts.length ? ` · ${bodyParts.join(' · ')}` : '';

    const messages = devices
      .filter((d) => allowedUserIds.has(String(d.userId)))
      .map((d) => ({
        to: d.expoPushToken,
        sound: 'default',
        title: 'New video available',
        body: `${title}${subtitle}`,
        data: {
          type: content.contentChannel === 'ott' ? 'ott_video' : 'learning_path_video',
          contentId: String(content._id),
          productCode,
          classNumber,
        },
        priority: 'high',
        channelId: 'videos',
      }));

    const result = await sendExpoPushMessages(messages);
    console.log('[PUSH] program content notify', String(content._id), {
      channel: content.contentChannel,
      recipients: messages.length,
      sent: result.sent,
    });
    return result;
  } catch (err) {
    console.error('[PUSH] notifyNewProgramContent failed:', err?.message || err);
    return { sent: 0, error: String(err?.message || err) };
  }
}
