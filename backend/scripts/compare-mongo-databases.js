/**
 * Compare document counts: old cluster vs new cluster.
 * Run: node scripts/compare-mongo-databases.js
 */
import dotenv from "dotenv";
import mongoose from "mongoose";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, "..", ".env") });

const OLD_URI =
  process.env.OLD_MONGO_URI ||
  "mongodb+srv://aslilearnai:amenityForge123@cluster0.lp2xgu2.mongodb.net/Vishwam-Lms?appName=Cluster0";
const NEW_URI = process.env.MONGO_URI;

async function summarize(label, uri) {
  const conn = mongoose.createConnection(uri, { serverSelectionTimeoutMS: 20000 });
  try {
    await conn.asPromise();
    const db = conn.db;
    const cols = await db.listCollections().toArray();
    const counts = {};
    for (const { name } of cols.sort((a, b) => a.name.localeCompare(b.name))) {
      if (name.startsWith("system.")) continue;
      counts[name] = await db.collection(name).countDocuments();
    }
    const total = Object.values(counts).reduce((s, n) => s + n, 0);
    return { ok: true, db: db.databaseName, counts, total, collections: Object.keys(counts).length };
  } catch (err) {
    return { ok: false, error: err.message };
  } finally {
    await conn.close().catch(() => {});
  }
}

console.log("Checking where your data lives...\n");

const [oldSnap, newSnap] = await Promise.all([
  summarize("OLD (previous)", OLD_URI),
  summarize("NEW (current .env)", NEW_URI),
]);

function printSnap(title, snap) {
  console.log(`=== ${title} ===`);
  if (!snap.ok) {
    console.log("  Could not connect:", snap.error);
    return;
  }
  console.log(`  Database: ${snap.db}`);
  console.log(`  Collections: ${snap.collections}, Total documents: ${snap.total}`);
  const top = Object.entries(snap.counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  for (const [name, n] of top) {
    console.log(`    ${name}: ${n}`);
  }
  console.log("");
}

printSnap("PREVIOUS cluster (aslilearnai / Vishwam-Lms)", oldSnap);
printSnap("CURRENT cluster (.env MONGO_URI)", newSnap);

if (oldSnap.ok && newSnap.ok) {
  if (oldSnap.total > 0 && newSnap.total === 0) {
    console.log("→ Your content is still on the OLD database. Run migration:");
    console.log('  $env:SOURCE_MONGO_URI="<old uri>"');
    console.log('  $env:TARGET_MONGO_URI="<new uri with Vishwam-LMS>"');
    console.log("  npm run migrate:mongo");
  } else if (oldSnap.total > newSnap.total) {
    console.log("→ NEW database has less data than OLD. Re-run migration to copy everything.");
  } else if (newSnap.total > 0) {
    console.log("→ NEW database has data. Ensure backend connects (see ✅ Connected in npm start).");
  }
}

process.exit(0);
