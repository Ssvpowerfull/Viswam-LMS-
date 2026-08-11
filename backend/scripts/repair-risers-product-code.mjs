/**
 * Canonicalize mistyped path product codes (IIT___RISERS → IIT_RISERS).
 * Run: node backend/scripts/repair-risers-product-code.mjs
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import Content from '../models/Content.js';
import PathTopicFolder from '../models/PathTopicFolder.js';
import Product from '../models/Product.js';
import { invalidateAdminLearningPathContentCache } from '../utils/adminLearningPathContent.js';

dotenv.config();
configureMongoDns();

const FROM = 'IIT___RISERS';
const TO = 'IIT_RISERS';

await mongoose.connect(process.env.MONGO_URI);

const contentResult = await Content.updateMany(
  { productCode: FROM },
  { $set: { productCode: TO } },
);
const folderResult = await PathTopicFolder.updateMany(
  { productCode: FROM },
  { $set: { productCode: TO } },
);
const productResult = await Product.updateMany(
  { code: FROM },
  { $set: { code: TO } },
);

console.log('Content updated:', contentResult.modifiedCount);
console.log('Folders updated:', folderResult.modifiedCount);
console.log('Products updated:', productResult.modifiedCount);

invalidateAdminLearningPathContentCache();
console.log('Cleared admin learning-path content cache.');

await mongoose.disconnect();
console.log('Done.');
