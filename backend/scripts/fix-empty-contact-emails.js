/**
 * One-time fix: remove empty contact emails and rebuild teacher email index.
 * Run: node backend/scripts/fix-empty-contact-emails.js
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { configureMongoDns } from '../config/mongo-dns.js';
import User from '../models/User.js';
import Teacher from '../models/Teacher.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI not set');
  configureMongoDns();
  await mongoose.connect(uri, { autoIndex: false });

  const { dropLegacyEmailIndexes, purgeEmptyContactEmails, ensureSparseEmailIndex } = await import(
    '../utils/loginIdentity.js',
  );

  for (const [label, model] of [
    ['users', User],
    ['teachers', Teacher],
  ]) {
    const collection = model.collection;
    console.log(`Repairing ${label}...`);
    await dropLegacyEmailIndexes(collection);
    const cleared = await purgeEmptyContactEmails(model);
    console.log(`  cleared blank emails: ${cleared}`);
    await ensureSparseEmailIndex(collection);
    const remaining = await collection.indexes();
    console.log(
      `  indexes:`,
      remaining.filter((i) => i.key?.email === 1).map((i) => `${i.name}(unique=${!!i.unique})`),
    );
  }

  console.log('Email index repair complete');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
