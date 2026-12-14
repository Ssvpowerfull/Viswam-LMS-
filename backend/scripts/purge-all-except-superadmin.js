/**
 * Remove all database data except super-admin account(s).
 *
 * Usage:
 *   npm run purge:all
 *   npm run purge:all -- --confirm
 */
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import { superAdminBootstrapCredentials } from '../constants/superAdminConstants.js';
import User from '../models/User.js';
import School from '../models/School.js';
import SchoolProductScope from '../models/SchoolProductScope.js';
import Class from '../models/Class.js';
import CatalogClass from '../models/CatalogClass.js';
import Subject from '../models/Subject.js';
import Product from '../models/Product.js';
import Content from '../models/Content.js';
import Exam from '../models/Exam.js';
import ExamResult from '../models/ExamResult.js';
import Event from '../models/Event.js';
import CalendarEvent from '../models/CalendarEvent.js';
import Board from '../models/Board.js';
import Video from '../models/Video.js';
import LearningPath from '../models/LearningPath.js';
import HomeworkSubmission from '../models/HomeworkSubmission.js';
import Assessment from '../models/Assessment.js';
import Teacher from '../models/Teacher.js';
import TeacherWorkDiary from '../models/TeacherWorkDiary.js';
import Timetable from '../models/Timetable.js';
import StudentRemark from '../models/StudentRemark.js';
import UserSession from '../models/UserSession.js';
import UserProgress from '../models/UserProgress.js';
import Stream from '../models/Stream.js';
import RiskAnalysisReport from '../models/RiskAnalysisReport.js';
import Question from '../models/Question.js';
import IQRankQuiz from '../models/IQRankQuiz.js';
import IQRankQuizResult from '../models/IQRankQuizResult.js';
import IQRankQuestion from '../models/IQRankQuestion.js';
import OttWatchlistItem from '../models/OttWatchlistItem.js';
import OttWatchProgress from '../models/OttWatchProgress.js';
import StudentVideoChapterProgress from '../models/StudentVideoChapterProgress.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

// The keep-list comes from .env, so build it after loading .env; never run with an empty keep-list.
const SUPER_ADMIN_CREDENTIALS_LIST = superAdminBootstrapCredentials();
if (SUPER_ADMIN_CREDENTIALS_LIST.length === 0) {
  console.error('Refusing to purge: set SUPER_ADMIN_BOOTSTRAP_PASSWORD in backend/.env so the super admin is kept.');
  process.exit(1);
}

const SUPER_EMAILS = SUPER_ADMIN_CREDENTIALS_LIST.map((c) => c.email.toLowerCase().trim());

const COLLECTIONS = [
  { name: 'OttWatchlistItem', model: OttWatchlistItem },
  { name: 'OttWatchProgress', model: OttWatchProgress },
  { name: 'StudentVideoChapterProgress', model: StudentVideoChapterProgress },
  { name: 'HomeworkSubmission', model: HomeworkSubmission },
  { name: 'ExamResult', model: ExamResult },
  { name: 'IQRankQuizResult', model: IQRankQuizResult },
  { name: 'UserProgress', model: UserProgress },
  { name: 'UserSession', model: UserSession },
  { name: 'StudentRemark', model: StudentRemark },
  { name: 'TeacherWorkDiary', model: TeacherWorkDiary },
  { name: 'RiskAnalysisReport', model: RiskAnalysisReport },
  { name: 'Content', model: Content },
  { name: 'Video', model: Video },
  { name: 'LearningPath', model: LearningPath },
  { name: 'Question', model: Question },
  { name: 'IQRankQuestion', model: IQRankQuestion },
  { name: 'IQRankQuiz', model: IQRankQuiz },
  { name: 'Assessment', model: Assessment },
  { name: 'Exam', model: Exam },
  { name: 'CalendarEvent', model: CalendarEvent },
  { name: 'Event', model: Event },
  { name: 'Timetable', model: Timetable },
  { name: 'Stream', model: Stream },
  { name: 'Subject', model: Subject },
  { name: 'Class', model: Class },
  { name: 'CatalogClass', model: CatalogClass },
  { name: 'SchoolProductScope', model: SchoolProductScope },
  { name: 'School', model: School },
  { name: 'Product', model: Product },
  { name: 'Teacher', model: Teacher },
  { name: 'Board', model: Board },
];

async function connect() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI missing in .env');
    process.exit(1);
  }
  configureMongoDns();
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 30000 });
  console.log('Connected:', mongoose.connection.db.databaseName);
}

async function ensureSuperAdminUsers() {
  for (const cred of SUPER_ADMIN_CREDENTIALS_LIST) {
    const email = cred.email.toLowerCase().trim();
    const hash = await bcrypt.hash(cred.password, 10);
    let user = await User.findOne({ email });
    if (user) {
      user.role = 'super-admin';
      user.fullName = cred.fullName;
      user.password = hash;
      user.isActive = true;
      await user.save();
      console.log(`Kept super-admin: ${email}`);
    } else {
      user = await User.create({
        email,
        password: hash,
        fullName: cred.fullName,
        role: 'super-admin',
        isActive: true,
      });
      console.log(`Created super-admin: ${email}`);
    }
  }
}

async function main() {
  const confirmed = process.argv.includes('--confirm');
  if (!confirmed) {
    console.log('This will DELETE all data except super-admin user(s).');
    console.log('Super-admin emails:', SUPER_EMAILS.join(', '));
    console.log('Re-run with: npm run purge:all -- --confirm');
    process.exit(0);
  }

  try {
    await connect();

    const userDelete = await User.deleteMany({
      role: { $ne: 'super-admin' },
      email: { $nin: SUPER_EMAILS },
    });
    console.log(`Deleted ${userDelete.deletedCount} non–super-admin users`);

    const straySuper = await User.deleteMany({
      role: 'super-admin',
      email: { $nin: SUPER_EMAILS },
    });
    if (straySuper.deletedCount) {
      console.log(`Removed ${straySuper.deletedCount} extra super-admin rows`);
    }

    for (const { name, model } of COLLECTIONS) {
      const r = await model.deleteMany({});
      console.log(`Cleared ${name}: ${r.deletedCount} documents`);
    }

    await ensureSuperAdminUsers();

    const remainingUsers = await User.countDocuments();
    console.log('\n========================================');
    console.log('PURGE COMPLETE');
    console.log('========================================');
    console.log(`Users remaining: ${remainingUsers}`);
    const users = await User.find().select('email role fullName');
    users.forEach((u) => console.log(`  - ${u.email} (${u.role})`));
    console.log('\nLog in as super admin:', SUPER_ADMIN_CREDENTIALS_LIST[0].email);
  } catch (err) {
    console.error('Purge failed:', err);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

main();
