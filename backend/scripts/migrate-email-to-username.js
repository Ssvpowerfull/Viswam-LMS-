/**
 * Add username from email for existing User + Teacher records.
 * Usage: node scripts/migrate-email-to-username.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';
import { usernameFromEmail, normalizeLoginId } from '../utils/loginIdentity.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function allocateUsername(Model, seed, excludeId) {
  let candidate = normalizeLoginId(seed);
  let n = 1;
  while (n < 10000) {
    const exists = await Model.findOne({
      username: candidate,
      ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    }).lean();
    if (!exists) return candidate;
    candidate = normalizeLoginId(`${seed}${n}`);
    n += 1;
  }
  throw new Error(`Could not allocate username for ${seed}`);
}

async function migrateCollection(Model, label) {
  const rows = await Model.find({}).select('_id email username').lean();
  let updated = 0;
  for (const row of rows) {
    if (row.username) continue;
    const seed = usernameFromEmail(row.email, label);
    const username = await allocateUsername(Model, seed, row._id);
    await Model.updateOne({ _id: row._id }, { $set: { username } });
    updated += 1;
    console.log(`  ${label} ${row.email || row._id} → ${username}`);
  }
  return updated;
}

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI missing');
    process.exit(1);
  }
  await mongoose.connect(uri);
  console.log('Migrating users to username...');
  const u = await migrateCollection(User, 'user');
  const t = await migrateCollection(Teacher, 'teacher');
  console.log(`Done. Users: ${u}, Teachers: ${t}`);

  for (const Model of [User, Teacher]) {
    try {
      await Model.collection.dropIndex('email_1');
      console.log(`Dropped legacy unique email index on ${Model.modelName}`);
    } catch {
      /* index may not exist */
    }
    try {
      await Model.collection.createIndex({ username: 1 }, { unique: true });
    } catch {
      /* may already exist */
    }
  }

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
