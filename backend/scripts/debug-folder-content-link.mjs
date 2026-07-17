import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import PathTopicFolder from '../models/PathTopicFolder.js';
import { productCodesMatchCatalog } from '../utils/productCatalogMatch.js';

dotenv.config();
configureMongoDns();
await mongoose.connect(process.env.MONGO_URI);

const teacherId = '6a33dcb5912ce14a377d8280';
const { loadTeacherAssignedLearningPathContents } = await import('../utils/teacherLearningPathContent.js');
const { listLicensedPathTopicFoldersForTeacher } = await import('../services/licensedPathTopicFolderService.js');

const groups = await loadTeacherAssignedLearningPathContents(teacherId);
const rows = groups.flatMap((g) => g.vishwamEduContent || []);

for (const code of ['EEL', 'IIT_RISERS', 'IIT_PRIME', 'IIT_WINNERS', 'RISERS_10', 'WINNERS_10']) {
  const licensed = await listLicensedPathTopicFoldersForTeacher(teacherId, code);
  const licensedIds = new Set(licensed.map((f) => String(f._id)));
  const prodRows = rows.filter((r) => productCodesMatchCatalog(code, r.productCode || ''));
  const withFolder = prodRows.filter((r) => r.pathTopicFolderId);
  const folderIds = [...new Set(withFolder.map((r) => String(r.pathTopicFolderId)))];
  const linked = withFolder.filter((r) => licensedIds.has(String(r.pathTopicFolderId)));
  const missing = folderIds.filter((fid) => !licensedIds.has(fid));

  console.log(`\n=== ${code} ===`);
  console.log('rows:', prodRows.length, 'withFolder:', withFolder.length, 'linked:', linked.length);
  console.log('licensed folders:', licensed.length);

  if (missing.length) {
    const docs = await PathTopicFolder.find({ _id: { $in: missing.slice(0, 5) } }).lean();
    for (const d of docs) {
      console.log('  unlicensed folder:', d.name, '| product:', d.productCode, '| active:', d.isActive);
    }
  }
}

await mongoose.disconnect();
