/**
 * Reactivate soft-deleted ABACUS path folders and relink orphan ABACUS path content.
 * Run: node backend/scripts/repair-abacus-path-folders.mjs
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import PathTopicFolder from '../models/PathTopicFolder.js';
import Content from '../models/Content.js';
import { reactivatePathTopicFolder } from '../services/pathTopicFolderService.js';

dotenv.config();
configureMongoDns();

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('No MONGO_URI');
  process.exit(1);
}

await mongoose.connect(uri);

const abacusFolders = await PathTopicFolder.find({ productCode: 'ABACUS' }).sort({ name: 1 });
console.log(`Found ${abacusFolders.length} ABACUS folder(s)`);

for (const folder of abacusFolders) {
  if (folder.isActive === false) {
    await reactivatePathTopicFolder(String(folder._id));
    console.log(`Restored folder: ${folder.name} (${folder._id})`);
  } else {
    console.log(`Already active: ${folder.name} (${folder._id})`);
  }
}

const activeFolders = await PathTopicFolder.find({
  productCode: 'ABACUS',
  isActive: { $ne: false },
}).lean();

const preferFolder =
  activeFolders.find((f) => String(f.name || '').toLowerCase() === 'demo') ||
  activeFolders[0];

if (!preferFolder) {
  console.log('No active ABACUS folder to link content.');
  await mongoose.disconnect();
  process.exit(0);
}

const orphanAbacus = await Content.find({
  productCode: 'ABACUS',
  isActive: { $ne: false },
  $or: [{ pathTopicFolderId: { $exists: false } }, { pathTopicFolderId: null }],
})
  .select('title pathTopicFolderId topic')
  .lean();

console.log(`Orphan ABACUS content rows: ${orphanAbacus.length}`);

for (const row of orphanAbacus) {
  await Content.updateOne(
    { _id: row._id },
    {
      $set: {
        pathTopicFolderId: preferFolder._id,
        topic: preferFolder.name,
      },
    },
  );
  console.log(`Linked "${row.title}" → folder "${preferFolder.name}"`);
}

console.log('Done.');
await mongoose.disconnect();
