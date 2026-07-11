import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import Product from '../models/Product.js';
import { provisionProductCurriculum, classNumbersForImport } from '../services/productCatalogService.js';
import Subject from '../models/Subject.js';

dotenv.config();
configureMongoDns();
await mongoose.connect(process.env.MONGO_URI);

const product = await Product.findOne({ code: 'ABACUS' });
console.log('catalogClassNumbers:', product?.catalogClassNumbers);

// What OTT frontend sends (3 classes from catalogCategories)
const ottClassNums = ['1', '2', '3'];
const imported = classNumbersForImport(product, { classNumbers: ottClassNums });
console.log('classNumbersForImport with [1,2,3]:', imported);

// First repair full levels
await provisionProductCurriculum('ABACUS', { classNumbers: Array.from({ length: 10 }, (_, i) => String(i + 1)) });

// Now simulate OTT sync exactly
const result = await provisionProductCurriculum('ABACUS', { classNumbers: ottClassNums });
console.log('OTT sync provision:', result);

const sj1 = await Subject.findOne({ productCode: 'ABACUS', name: 'SJ1_1' }).lean();
const activeC1 = await Subject.find({ productCode: 'ABACUS', classNumber: '1', isActive: { $ne: false } }).lean();
console.log('SJ1_1 active:', sj1?.isActive);
console.log('Active c1 count:', activeC1.length);
console.log('Active c1 sample:', activeC1.slice(0, 5).map((s) => s.name));

await mongoose.disconnect();
