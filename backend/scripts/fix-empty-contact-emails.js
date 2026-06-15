/**
 * One-time fix: remove empty contact emails and rebuild teacher email index.
 * Run: node backend/scripts/fix-empty-contact-emails.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { ensureTeacherContactEmailIndex, ensureUserOptionalEmailIndex, purgeEmptyContactEmails } from '../utils/loginIdentity.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI not set');
  await mongoose.connect(uri);

  const userRes = await purgeEmptyContactEmails(User);
  const teacherRes = await purgeEmptyContactEmails(Teacher);
  await ensureUserOptionalEmailIndex(User);
  await ensureTeacherContactEmailIndex(Teacher);

  console.log(`Users cleared: ${userRes}`);
  console.log(`Teachers cleared: ${teacherRes}`);
  console.log('Teacher email indexes cleared; sparse non-unique index created');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
