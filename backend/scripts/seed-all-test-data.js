/**
 * Seed demo data across products, schools, classes, students, OTT, learning paths, and curriculum.
 *
 * Usage:
 *   npm run seed:all
 *   npm run seed:all -- --fresh   # remove prior demo seed rows first
 */
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import User from '../models/User.js';
import School from '../models/School.js';
import Class from '../models/Class.js';
import Subject from '../models/Subject.js';
import Product from '../models/Product.js';
import Content from '../models/Content.js';
import Exam from '../models/Exam.js';
import { seedProductsIfEmpty } from '../services/productService.js';
import { provisionProductCurriculum } from '../services/productCatalogService.js';
import { provisionClassesForSchoolAdmin } from '../services/schoolClassProvisioning.js';
import { productCodeToLegacyBoard } from '../constants/products.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const SEED_MARK = '[VISWAM_DEMO_SEED]';
const DEMO_DOMAIN = '@viswam.demo';
const SAMPLE_MP4 =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';
const SAMPLE_PDF = 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf';

const ACCOUNTS = {
  superAdmin: { email: 'amenityforge@gmail.com', password: 'Amenity', fullName: 'Super Admin', role: 'super-admin' },
  admin: { email: `demo.admin${DEMO_DOMAIN}`, password: 'Demo123', fullName: 'Demo School Admin', role: 'admin' },
  teacher: { email: `demo.teacher${DEMO_DOMAIN}`, password: 'Demo123', fullName: 'Demo Teacher', role: 'teacher' },
  student1: { email: `demo.student${DEMO_DOMAIN}`, password: 'Demo123', fullName: 'Demo Student Class 1', role: 'student' },
  student2: { email: `demo.student2${DEMO_DOMAIN}`, password: 'Demo123', fullName: 'Demo Student Class 2', role: 'student' },
  studentAkhilesh: { email: 'akhilesh@gmail.com', password: 'Demo123', fullName: 'Akhilesh S', role: 'student' },
};

const PRODUCT_ABACUS = {
  code: 'ABACUS',
  name: 'Abacus',
  description: 'Abacus mental math program',
  catalogSubjects: ['Maths'],
  allowedContentTypes: ['TextBook', 'Workbook', 'Video', 'Material', 'Homework'],
  sortOrder: 1,
};

async function connect() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI missing in .env');
    process.exit(1);
  }
  const rawDb = uri.split('/').pop()?.split('?')[0] || '';
  const dbName = decodeURIComponent(rawDb);
  if (/\s/.test(dbName) || /%20/i.test(rawDb)) {
    console.error('Invalid database name (no spaces). Use Vishwam-LMS in MONGO_URI');
    process.exit(1);
  }
  configureMongoDns();
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 30000 });
  console.log('Connected:', mongoose.connection.db.databaseName);
}

async function upsertUser({ email, password, ...rest }) {
  const normalized = email.toLowerCase().trim();
  const hash = await bcrypt.hash(password, 10);
  let user = await User.findOne({ email: normalized });
  if (user) {
    Object.assign(user, rest, { password: hash, isActive: true });
    await user.save();
    return user;
  }
  return User.create({ email: normalized, password: hash, isActive: true, ...rest });
}

async function ensureAbacusProduct() {
  await seedProductsIfEmpty();
  let product = await Product.findOne({ code: PRODUCT_ABACUS.code });
  if (!product) {
    product = await Product.create({ ...PRODUCT_ABACUS, isActive: true, isPremium: false });
    console.log('Created product ABACUS');
  } else {
    product.catalogSubjects = PRODUCT_ABACUS.catalogSubjects;
    product.name = PRODUCT_ABACUS.name;
    product.allowedContentTypes = PRODUCT_ABACUS.allowedContentTypes;
    await product.save();
    console.log('Updated product ABACUS');
  }
  const prov = await provisionProductCurriculum('ABACUS', {
    classNumbers: ['1', '2', '3'],
  });
  console.log('Curriculum:', prov);
  return product;
}

async function ensureDemoSchool(adminUser) {
  let school = await School.findOne({ name: 'Viswam Demo School' });
  if (!school) {
    school = await School.create({
      name: 'Viswam Demo School',
      contactPerson: adminUser.fullName,
      phone: '+919999999001',
      primaryProductCode: 'ABACUS',
      productCodes: ['ABACUS'],
      productAssignments: [
        { productCode: 'ABACUS', classesFrom: '1', classesTo: '5', maxStrength: 40 },
      ],
      curriculumBoard: 'ASLI_EXCLUSIVE_SCHOOLS',
      isAsliPrepExclusive: true,
      adminUserId: adminUser._id,
    });
    console.log('Created school:', school.name);
  } else {
    school.adminUserId = adminUser._id;
    school.productAssignments = [
      { productCode: 'ABACUS', classesFrom: '1', classesTo: '5', maxStrength: 40 },
    ];
    school.primaryProductCode = 'ABACUS';
    school.productCodes = ['ABACUS'];
    await school.save();
    console.log('Updated school:', school.name);
  }

  adminUser.schoolId = school._id;
  adminUser.schoolName = school.name;
  adminUser.primaryProductCode = 'ABACUS';
  adminUser.productCodes = ['ABACUS'];
  adminUser.productAssignments = school.productAssignments;
  adminUser.board = 'ASLI_EXCLUSIVE_SCHOOLS';
  adminUser.isAsliPrepExclusive = true;
  await adminUser.save();

  await provisionClassesForSchoolAdmin(adminUser._id, school, school.productAssignments);
  return school;
}

async function getSubject(productCode, classNumber, plainName) {
  const storedName = `${plainName}_${classNumber}`;
  return Subject.findOne({
    productCode,
    classNumber: String(classNumber),
    name: storedName,
    isActive: { $ne: false },
  });
}

async function wireClassWithSubjects(admin, classNumber, section = 'A') {
  const maths = await getSubject('ABACUS', classNumber, 'Maths');
  if (!maths) throw new Error(`Subject Maths_${classNumber} missing — run curriculum provision`);

  let cls = await Class.findOne({
    assignedAdmin: admin._id,
    classNumber: String(classNumber),
    section,
  });
  if (!cls) {
    cls = await Class.create({
      classNumber: String(classNumber),
      section,
      name: `Class ${classNumber}-${section}`,
      assignedAdmin: admin._id,
      board: productCodeToLegacyBoard('ABACUS'),
      productCode: 'ABACUS',
      assignedSubjects: [maths._id],
      isActive: true,
    });
  } else {
    const ids = new Set((cls.assignedSubjects || []).map(String));
    ids.add(String(maths._id));
    cls.assignedSubjects = [...ids];
    cls.productCode = 'ABACUS';
    await cls.save();
  }
  return { cls, maths };
}

async function ensureStudent({ account, admin, school, classNumber }) {
  const { cls, maths } = await wireClassWithSubjects(admin, classNumber);
  const student = await upsertUser({
    ...account,
    role: 'student',
    classNumber: String(classNumber),
    assignedAdmin: admin._id,
    assignedClass: cls._id,
    assignedSubjects: [maths._id],
    schoolId: school._id,
    board: 'ASLI_EXCLUSIVE_SCHOOLS',
    primaryProductCode: 'ABACUS',
    licensedProductCode: 'ABACUS',
    productCodes: ['ABACUS'],
    isAsliPrepExclusive: true,
    details: SEED_MARK,
  });
  console.log(`Student ready: ${student.email} → Class ${classNumber}, Maths`);
  return student;
}

async function seedChannelContent(subject, classNumber, productCode) {
  const legacyBoard = productCodeToLegacyBoard(productCode);
  const base = {
    subject: subject._id,
    classNumber: String(classNumber),
    productCode,
    board: legacyBoard,
    isActive: true,
    date: new Date(),
    description: SEED_MARK,
  };

  const ottTitles = [
    'Introduction to Abacus — Beads & Basics',
    'Level 1 — Single-digit addition',
    'Level 1 — Mental math practice',
  ];
  for (const title of ottTitles) {
    const exists = await Content.findOne({
      title,
      contentChannel: 'ott',
      subject: subject._id,
      classNumber: String(classNumber),
    });
    if (!exists) {
      await Content.create({
        ...base,
        title,
        type: 'Video',
        contentChannel: 'ott',
        fileUrl: SAMPLE_MP4,
        streamable: true,
        downloadable: false,
        maxStreamQuality: '720p',
        duration: 600,
        createdBy: 'super-admin',
      });
    }
  }

  const ytLinks = [
    { title: 'Math fundamentals — counting', url: 'https://www.youtube.com/watch?v=aircAruvnKk' },
    { title: 'Patterns and numbers', url: 'https://www.youtube.com/watch?v=WUvTyaaGkz0' },
  ];
  for (const { title, url } of ytLinks) {
    const exists = await Content.findOne({
      title,
      contentChannel: 'learning_path',
      subject: subject._id,
    });
    if (!exists) {
      await Content.create({
        ...base,
        title,
        type: 'Video',
        contentChannel: 'learning_path',
        fileUrl: url,
        createdBy: 'super-admin',
      });
    }
  }

  const books = [
    { title: 'Abacus Workbook — Chapter 1', type: 'Workbook' },
    { title: 'Maths Reference — Class ' + classNumber, type: 'TextBook' },
    { title: 'Practice Homework — Week 1', type: 'Homework' },
  ];
  for (const { title, type } of books) {
    const exists = await Content.findOne({
      title,
      contentChannel: 'curriculum',
      subject: subject._id,
      type,
    });
    if (!exists) {
      await Content.create({
        ...base,
        title,
        type,
        contentChannel: 'curriculum',
        fileUrl: SAMPLE_PDF,
        createdBy: 'super-admin',
      });
    }
  }

  console.log(`Content seeded for Maths Class ${classNumber}`);
}

async function seedDemoExam(superAdmin) {
  const title = 'Demo Quiz — Abacus Level 1';
  let exam = await Exam.findOne({ title });
  if (exam) return exam;
  const end = new Date();
  end.setDate(end.getDate() + 14);
  exam = await Exam.create({
    title,
    description: SEED_MARK + ' Quick practice quiz for demo students',
    examType: 'practice',
    classNumber: '1',
    subject: 'maths',
    subjects: ['maths'],
    maxAttempts: 3,
    duration: 15,
    totalQuestions: 5,
    totalMarks: 25,
    isActive: true,
    startDate: new Date(),
    endDate: end,
    createdBy: superAdmin._id,
    createdByRole: 'super-admin',
    board: 'ASLI_EXCLUSIVE_SCHOOLS',
  });
  console.log('Created demo exam:', title);
  return exam;
}

async function removeDemoSeed() {
  console.log('Removing previous demo seed...');
  const demoUsers = await User.find({
    $or: [
      { email: { $regex: /@viswam\.demo$/i } },
      { details: SEED_MARK },
    ],
  }).select('_id email');
  const demoIds = demoUsers.map((u) => u._id);

  await Content.deleteMany({ description: SEED_MARK });
  await Exam.deleteMany({ description: { $regex: SEED_MARK } });
  if (demoIds.length) {
    await Class.deleteMany({ assignedAdmin: { $in: demoIds } });
    await User.deleteMany({ _id: { $in: demoIds } });
  }
  await School.deleteMany({ name: 'Viswam Demo School' });
  console.log('Demo cleanup done');
}

async function main() {
  const fresh = process.argv.includes('--fresh');
  try {
    await connect();
    if (fresh) await removeDemoSeed();

    console.log('\n--- Users ---');
    const superAdmin = await upsertUser(ACCOUNTS.superAdmin);
    const admin = await upsertUser({
      ...ACCOUNTS.admin,
      schoolName: 'Viswam Demo School',
      board: 'ASLI_EXCLUSIVE_SCHOOLS',
      primaryProductCode: 'ABACUS',
      productCodes: ['ABACUS'],
      isAsliPrepExclusive: true,
    });
    await upsertUser({
      ...ACCOUNTS.teacher,
      assignedAdmin: admin._id,
      board: 'ASLI_EXCLUSIVE_SCHOOLS',
    });

    console.log('\n--- Products & curriculum ---');
    await ensureAbacusProduct();

    console.log('\n--- School & classes ---');
    const school = await ensureDemoSchool(admin);

    console.log('\n--- Students ---');
    await ensureStudent({
      account: ACCOUNTS.student1,
      admin,
      school,
      classNumber: '1',
    });
    await ensureStudent({
      account: ACCOUNTS.student2,
      admin,
      school,
      classNumber: '2',
    });
    const akhilesh = await User.findOne({ email: ACCOUNTS.studentAkhilesh.email });
    if (akhilesh) {
      await ensureStudent({
        account: { ...ACCOUNTS.studentAkhilesh, password: ACCOUNTS.studentAkhilesh.password },
        admin,
        school,
        classNumber: '1',
      });
      console.log('Updated existing akhilesh@gmail.com for Class 1 ABACUS');
    }

    console.log('\n--- Content (OTT, learning paths, books) ---');
    const maths1 = await getSubject('ABACUS', '1', 'Maths');
    const maths2 = await getSubject('ABACUS', '2', 'Maths');
    await seedChannelContent(maths1, '1', 'ABACUS');
    await seedChannelContent(maths2, '2', 'ABACUS');

    console.log('\n--- Exam ---');
    await seedDemoExam(superAdmin);

    console.log('\n========================================');
    console.log('DEMO SEED COMPLETE — login accounts');
    console.log('========================================');
    console.log('Super Admin :', ACCOUNTS.superAdmin.email, '/', ACCOUNTS.superAdmin.password);
    console.log('School Admin:', ACCOUNTS.admin.email, '/', ACCOUNTS.admin.password);
    console.log('Teacher     :', ACCOUNTS.teacher.email, '/', ACCOUNTS.teacher.password);
    console.log('Student C1  :', ACCOUNTS.student1.email, '/', ACCOUNTS.student1.password);
    console.log('Student C2  :', ACCOUNTS.student2.email, '/', ACCOUNTS.student2.password);
    if (akhilesh) console.log('Student     :', ACCOUNTS.studentAkhilesh.email, '/', ACCOUNTS.studentAkhilesh.password);
    console.log('\nOTT videos: 3 per class | Learning paths: 2 | Books/homework: 3');
    console.log('Re-run with --fresh to reset demo data only');
  } catch (err) {
    console.error('Seed failed:', err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

main();
