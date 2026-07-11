import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import PathTopicFolder from '../models/PathTopicFolder.js';
import Content from '../models/Content.js';

dotenv.config();
configureMongoDns();

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('No MONGO_URI');
  process.exit(1);
}

await mongoose.connect(uri);
const folders = await PathTopicFolder.find({})
  .sort({ productCode: 1, sortOrder: 1, name: 1 })
  .lean();

const activeCount = folders.filter((f) => f.isActive !== false).length;

console.log('Total folders:', folders.length);
console.log('Active folders (shown in Super Admin):', activeCount);
console.log('---');

if (folders.length === 0) {
  console.log('No path topic folders found in database.');
} else {
  const byProduct = {};
  for (const f of folders) {
    const pc = f.productCode || 'UNKNOWN';
    if (!byProduct[pc]) byProduct[pc] = [];
    byProduct[pc].push(f);
  }
  for (const [pc, list] of Object.entries(byProduct)) {
    console.log(`Product: ${pc} (${list.length} folders)`);
    for (const f of list) {
      const parent = f.parentFolderId ? `child of ${f.parentFolderId}` : 'root';
      console.log(`  - ${f.name} | id: ${f._id} | ${parent} | active: ${f.isActive}`);
    }
    console.log('');
  }
}

const contentInFolders = await Content.find({
  pathTopicFolderId: { $exists: true, $ne: null },
})
  .select('title productCode pathTopicFolderId contentChannel classNumber isActive')
  .lean();

console.log('Videos assigned to path folders:', contentInFolders.length);
if (contentInFolders.length > 0) {
  for (const c of contentInFolders) {
    console.log(
      `  - ${c.title || '(no title)'} | product: ${c.productCode} | folder: ${c.pathTopicFolderId} | channel: ${c.contentChannel || 'none'} | class: ${c.classNumber || '(none)'} | active: ${c.isActive !== false}`,
    );
  }
} else {
  console.log('  (none)');
}

try {
  const ProductLicense = (await import('../models/ProductLicense.js')).default;
  const codes = [...new Set(folders.map((f) => f.productCode))];
  for (const code of codes) {
    const count = await ProductLicense.countDocuments({
      productCode: code,
      isActive: { $ne: false },
    });
    console.log(`Schools licensed for ${code}: ${count}`);
  }
} catch (e) {
  console.log('Could not load product licenses:', e.message);
}

await mongoose.disconnect();
