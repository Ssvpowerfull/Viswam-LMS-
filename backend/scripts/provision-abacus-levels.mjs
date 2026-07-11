import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import { provisionProductCurriculum } from '../services/productCatalogService.js';
import Subject from '../models/Subject.js';

dotenv.config();
configureMongoDns();

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('No MONGO_URI');
  process.exit(1);
}

await mongoose.connect(uri);

const classNumbers = Array.from({ length: 10 }, (_, i) => String(i + 1));
const result = await provisionProductCurriculum('ABACUS', { classNumbers });
console.log(JSON.stringify(result, null, 2));

const sj1 = await Subject.findOne({
  productCode: 'ABACUS',
  classNumber: '1',
  name: 'SJ1_1',
}).lean();
console.log('SJ1_1 active:', sj1?.isActive, 'id:', sj1?._id);

const activeC1 = await Subject.countDocuments({
  productCode: 'ABACUS',
  classNumber: '1',
  isActive: { $ne: false },
});
console.log('Class 1 active subjects:', activeC1);

await mongoose.disconnect();
