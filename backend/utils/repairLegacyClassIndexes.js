import mongoose from 'mongoose';

/** Remove obsolete global unique index on classes.name (schema uses per-admin compound key). */
export async function repairLegacyClassIndexes() {
  const db = mongoose.connection?.db;
  if (!db) return;

  try {
    const coll = db.collection('classes');
    const indexes = await coll.indexes();
    const legacy = indexes.find((idx) => idx.name === 'name_1' && idx.unique);
    if (legacy) {
      await coll.dropIndex('name_1');
      console.log('🛠️  Dropped legacy unique index classes.name_1');
    }
  } catch (err) {
    console.warn('⚠️  Could not repair classes indexes:', err?.message || err);
  }
}
