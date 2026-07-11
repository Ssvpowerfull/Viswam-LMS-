import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import { getProductCurriculum } from '../services/productCatalogService.js';
import Subject from '../models/Subject.js';

dotenv.config();
configureMongoDns();
await mongoose.connect(process.env.MONGO_URI);

const sj1 = await Subject.findOne({ productCode: 'ABACUS', name: 'SJ1_1' }).lean();
const activeC1 = await Subject.countDocuments({
  productCode: 'ABACUS',
  classNumber: '1',
  isActive: { $ne: false },
});
const curriculum = await getProductCurriculum('ABACUS');
const apiSj1 = (curriculum?.subjects || []).filter((s) => String(s.name).includes('SJ1'));

console.log('SJ1_1 row:', sj1 ? { id: sj1._id, name: sj1.name, classNumber: sj1.classNumber, isActive: sj1.isActive } : null);
console.log('Active class-1 subjects:', activeC1);
console.log('API subject count:', curriculum?.subjects?.length);
console.log('API SJ1 rows:', apiSj1.slice(0, 5));

const activeC1Rows = await Subject.find({
  productCode: 'ABACUS',
  classNumber: '1',
  isActive: { $ne: false },
}).lean();
console.log('Active class-1 names:', activeC1Rows.map((s) => s.name));

const Product = (await import('../models/Product.js')).default;
const product = await Product.findOne({ code: /abacus/i }).lean();
console.log('Product:', product ? { code: product.code, structureType: product.structureType, catalogCategories: product.catalogCategories } : null);

const cats = await getCatalogCategories();
const levels = [];
for (const cat of cats) {
  for (const level of cat.levels || []) levels.push(level);
}
console.log('Catalog levels sample:', levels.slice(0, 8));

await mongoose.disconnect();
