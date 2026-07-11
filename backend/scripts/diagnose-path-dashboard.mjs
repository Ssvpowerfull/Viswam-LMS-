import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import User from '../models/User.js';
import School from '../models/School.js';
import Content from '../models/Content.js';
import PathTopicFolder from '../models/PathTopicFolder.js';
import { getProductAssignmentsForAdmin } from '../services/productLicenseService.js';
import { loadAdminAssignedLearningPathContents } from '../utils/adminLearningPathContent.js';
import { listPathTopicFolders } from '../services/pathTopicFolderService.js';

dotenv.config();
configureMongoDns();

await mongoose.connect(process.env.MONGO_URI);

const admins = await User.find({ role: 'admin' })
  .select('_id name email schoolId productAssignments')
  .limit(10)
  .lean();

console.log('=== School admins ===');
for (const admin of admins) {
  const assignments = await getProductAssignmentsForAdmin(admin._id);
  const codes = assignments.map((a) => a.productCode).join(', ') || '(none)';
  console.log(`${admin.name || admin.email} (${admin._id}) → products: ${codes}`);
}

const testAdmin = admins[0];
if (!testAdmin) {
  console.log('No admin found');
  process.exit(0);
}

console.log('\n=== Testing loadAdminAssignedLearningPathContents for', testAdmin.email || testAdmin.name, '===');
const rows = await loadAdminAssignedLearningPathContents(String(testAdmin._id), { skipClassSync: true });
const pathRows = rows.filter((r) => r.pathTopicFolderId);
console.log('Total learning path rows:', rows.length);
console.log('Rows with pathTopicFolderId:', pathRows.length);
for (const r of pathRows.slice(0, 10)) {
  console.log(`  - ${r.title} | product: ${r.productCode} | folder: ${r.pathTopicFolderId} | class: ${r.classNumber}`);
}

const folders = await listPathTopicFolders();
console.log('\nActive folders globally:', folders.length);

const content = await Content.find({
  pathTopicFolderId: { $exists: true, $ne: null },
  isActive: { $ne: false },
}).select('title productCode pathTopicFolderId classNumber contentChannel').lean();
console.log('Active content in folders:', content.length);

await mongoose.disconnect();
