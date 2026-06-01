/**
 * Quick MongoDB connectivity check. Run: node scripts/test-mongo-connection.js
 */
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env') });

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('MONGO_URI missing in .env');
  process.exit(1);
}

const rawDb = uri.split('/').pop()?.split('?')[0] || '';
const dbName = decodeURIComponent(rawDb);
console.log('Database:', dbName);

if (/\s/.test(dbName)) {
  console.error('FAIL: database name contains spaces. Use Vishwam-LMS');
  process.exit(1);
}

try {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 25000 });
  const count = await mongoose.connection.db.collection('users').countDocuments();
  console.log('OK: connected. users count =', count);
  await mongoose.disconnect();
} catch (err) {
  console.error('FAIL:', err.message);
  process.exit(1);
}
