/**
 * Copy all collections from SOURCE_MONGO_URI to TARGET_MONGO_URI.
 * Usage (PowerShell):
 *   $env:SOURCE_MONGO_URI="mongodb+srv://..."
 *   $env:TARGET_MONGO_URI="mongodb+srv://..."
 *   node scripts/migrate-mongo-cluster.js
 */
import dns from "node:dns";
import mongoose from "mongoose";

// Windows / some networks block default DNS SRV lookups for mongodb+srv
dns.setServers(["8.8.8.8", "8.8.4.4", "1.1.1.1"]);

const SOURCE_URI = process.env.SOURCE_MONGO_URI;
const TARGET_URI = process.env.TARGET_MONGO_URI;
const BATCH_SIZE = Number(process.env.MIGRATE_BATCH_SIZE || 250);

if (!SOURCE_URI || !TARGET_URI) {
  console.error("Set SOURCE_MONGO_URI and TARGET_MONGO_URI environment variables.");
  process.exit(1);
}

async function copyIndexes(sourceCol, targetCol) {
  const indexes = await sourceCol.indexes();
  for (const idx of indexes) {
    if (idx.name === "_id_") continue;
    const { key, name, v, ...opts } = idx;
    const cleanOpts = { ...opts };
    delete cleanOpts.ns;
    delete cleanOpts.background;
    try {
      await targetCol.createIndex(key, { ...cleanOpts, name });
    } catch (err) {
      console.warn(`  index ${name}: ${err.message}`);
    }
  }
}

async function copyCollection(sourceDb, targetDb, name) {
  const sourceCol = sourceDb.collection(name);
  const targetCol = targetDb.collection(name);
  const total = await sourceCol.countDocuments();
  console.log(`\n[${name}] ${total} documents`);

  if (total === 0) return { name, copied: 0 };

  await targetCol.deleteMany({});

  let copied = 0;
  let batch = [];
  const cursor = sourceCol.find({}).batchSize(BATCH_SIZE);

  for await (const doc of cursor) {
    batch.push(doc);
    if (batch.length >= BATCH_SIZE) {
      await targetCol.insertMany(batch, { ordered: false });
      copied += batch.length;
      batch = [];
      process.stdout.write(`  ${copied}/${total}\r`);
    }
  }
  if (batch.length) {
    await targetCol.insertMany(batch, { ordered: false });
    copied += batch.length;
  }

  await copyIndexes(sourceCol, targetCol);
  console.log(`  done: ${copied} documents`);
  return { name, copied };
}

async function main() {
  console.log("Connecting to source...");
  const sourceConn = mongoose.createConnection(SOURCE_URI, {
    serverSelectionTimeoutMS: 60000,
  });
  console.log("Connecting to target...");
  const targetConn = mongoose.createConnection(TARGET_URI, {
    serverSelectionTimeoutMS: 60000,
  });

  await Promise.all([sourceConn.asPromise(), targetConn.asPromise()]);

  const sourceDb = sourceConn.db;
  const targetDb = targetConn.db;
  console.log(`Source DB: ${sourceDb.databaseName}`);
  console.log(`Target DB: ${targetDb.databaseName}`);

  const collections = (await sourceDb.listCollections().toArray())
    .map((c) => c.name)
    .filter((n) => !n.startsWith("system."));

  const results = [];
  for (const name of collections.sort()) {
    results.push(await copyCollection(sourceDb, targetDb, name));
  }

  const totalCopied = results.reduce((s, r) => s + r.copied, 0);
  console.log(`\nMigration complete: ${collections.length} collections, ${totalCopied} documents.`);

  await sourceConn.close();
  await targetConn.close();
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
