/**
 * One-time fix: remove empty-string contact emails that block new teacher/student creation.
 * Run: node backend/scripts/fix-empty-contact-emails.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI not set');
  await mongoose.connect(uri);

  const userRes = await User.updateMany(
    { $or: [{ email: '' }, { email: null }] },
    { $unset: { email: '' } },
  );
  const teacherRes = await Teacher.updateMany(
    { $or: [{ email: '' }, { email: null }] },
    { $unset: { email: '' } },
  );

  try {
    await Teacher.collection.dropIndex('email_1');
    console.log('Dropped legacy teachers.email_1 index');
  } catch {
    /* index may not exist */
  }
  await Teacher.collection.createIndex({ email: 1 }, { unique: true, sparse: true });
  console.log('Ensured sparse unique index on teachers.email');

  console.log(`Users cleared: ${userRes.modifiedCount}`);
  console.log(`Teachers cleared: ${teacherRes.modifiedCount}`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
