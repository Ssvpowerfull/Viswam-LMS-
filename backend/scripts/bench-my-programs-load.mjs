import 'dotenv/config';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { loadStudentLearningPathContents } from '../utils/studentLearningPathContent.js';
import { loadAdminAssignedLearningPathContents } from '../utils/adminLearningPathContent.js';
import { buildStudentDashboardBootstrap } from '../services/student-dashboard-bootstrap.js';
import { buildWorkspaceWithCapacity } from '../services/productLicenseService.js';
import { resolveSubjectContentIdsMany } from '../utils/resolveSubjectContentIds.js';
import Subject from '../models/Subject.js';

function ms(start) {
  return Math.round(performance.now() - start);
}

async function time(label, fn) {
  const t0 = performance.now();
  const result = await fn();
  const elapsed = ms(t0);
  let extra = '';
  if (Array.isArray(result)) extra = ` rows=${result.length}`;
  else if (result && typeof result === 'object') {
    if (result.ok) extra = ` ok subjects=${result.subjects?.length ?? 0} contents=${result.contents?.length ?? 0}`;
    if (result.classes) extra = ` classes=${result.classes.length} products=${result.products?.length ?? 0}`;
  }
  console.log(`${label}: ${elapsed}ms${extra}`);
  return { elapsed, result };
}

await mongoose.connect(process.env.MONGO_URI);

const student = await User.findOne({
  role: 'student',
  assignedAdmin: { $exists: true, $ne: null },
})
  .select('_id classNumber assignedAdmin')
  .lean();

const adminId = student?.assignedAdmin
  ? String(student.assignedAdmin._id || student.assignedAdmin)
  : String(
      (
        await User.findOne({ role: 'admin' }).select('_id').lean()
      )?._id || '',
    );

if (!student || !adminId) {
  console.log('No student/admin found to benchmark');
  await mongoose.disconnect();
  process.exit(0);
}

console.log(`student=${student._id} class=${student.classNumber || '?'} admin=${adminId}`);
console.log('--- cold ---');

await time('student learning-paths (class-scoped)', () =>
  loadStudentLearningPathContents(String(student._id)),
);

await time('admin learning-paths (school-wide, skip sync)', () =>
  loadAdminAssignedLearningPathContents(adminId, { skipClassSync: true }),
);

await time('student dashboard-bootstrap #1', () =>
  buildStudentDashboardBootstrap(String(student._id)),
);

await time('admin workspace GET (no provision)', () => buildWorkspaceWithCapacity(adminId));

const subjectIds = (
  await Subject.find({ isActive: true }).select('_id').limit(25).lean()
).map((s) => s._id);

await time(`resolveSubjectContentIdsMany (${subjectIds.length} seeds)`, () =>
  resolveSubjectContentIdsMany(subjectIds),
);

console.log('--- warm/cache ---');

await time('student learning-paths #2 (cache)', () =>
  loadStudentLearningPathContents(String(student._id)),
);

await time('student dashboard-bootstrap #2 (cache)', () =>
  buildStudentDashboardBootstrap(String(student._id)),
);

await time('admin learning-paths #2 (cache)', () =>
  loadAdminAssignedLearningPathContents(adminId, { skipClassSync: true }),
);

await mongoose.disconnect();
