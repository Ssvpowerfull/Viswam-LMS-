import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import Product from '../models/Product.js';
import Subject from '../models/Subject.js';

dotenv.config();
configureMongoDns();

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('No MONGO_URI');
  process.exit(1);
}

await mongoose.connect(uri);

const products = await Product.find({
  $or: [{ code: /ABACUS/i }, { name: /abacus/i }],
}).lean();

for (const p of products) {
  console.log('=== Product:', p.code, '|', p.name, '===');
  console.log('structureType:', p.structureType);
  console.log('sameSubjectsForAllClasses:', p.sameSubjectsForAllClasses);
  console.log('catalogClassNumbers:', JSON.stringify(p.catalogClassNumbers));
  console.log('catalogSubjects:', JSON.stringify(p.catalogSubjects));
  console.log('catalogCategories:', JSON.stringify(p.catalogCategories));
  console.log('subjectsByClass:', JSON.stringify(p.subjectsByClass, null, 2));

  const subs = await Subject.find({ productCode: p.code })
    .sort({ classNumber: 1, name: 1 })
    .lean();
  console.log(`Subjects in DB for ${p.code}: ${subs.length}`);
  for (const s of subs) {
    console.log(
      `  class ${s.classNumber} | ${s.name} | active: ${s.isActive} | id: ${s._id}`,
    );
  }
}

await mongoose.disconnect();
