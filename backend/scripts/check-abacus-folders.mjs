import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import Content from '../models/Content.js';
import PathTopicFolder from '../models/PathTopicFolder.js';
import { listPathTopicFolders } from '../services/pathTopicFolderService.js';

dotenv.config();
configureMongoDns();
await mongoose.connect(process.env.MONGO_URI);

const abacusContent = await Content.find({ productCode: 'ABACUS' })
  .select('title pathTopicFolderId isActive contentChannel')
  .lean();
console.log('ABACUS content rows:', abacusContent);

const allAbacusFolders = await PathTopicFolder.find({ productCode: 'ABACUS' }).lean();
console.log('All ABACUS folders:', allAbacusFolders.map((f) => ({ id: f._id, name: f.name, isActive: f.isActive })));

const activeViaApi = await listPathTopicFolders('ABACUS');
console.log('Active via API:', activeViaApi);

await mongoose.disconnect();
