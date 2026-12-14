#!/usr/bin/env bash
# Copy the current Viswam database into the QA Atlas cluster (target = MONGO_URI in backend/.env).
# Usage: SOURCE_MONGO_URI='mongodb+srv://user:pass@host/dbname' tools/qa/copy_db_to_qa.sh
# The source is only read. The target's collections are emptied and refilled by scripts/migrate-mongo-cluster.js.
set -euo pipefail
cd "$(dirname "$0")/../../backend"
: "${SOURCE_MONGO_URI:?set SOURCE_MONGO_URI to the current database}"
TARGET=$(sed -n 's/^MONGO_URI=//p' .env)
host() { sed -E 's#^mongodb(\+srv)?://([^@]*@)?([^/?]+).*#\3#' <<<"$1"; }
QA_HOST=viswam-qa.mvmbaay.mongodb.net
[[ "$(host "$TARGET")" == "$QA_HOST" ]] || { echo "Refusing: target is not the QA cluster ($QA_HOST)"; exit 1; }
[[ "$(host "$SOURCE_MONGO_URI")" != "$QA_HOST" ]] || { echo "Refusing: source is the QA cluster"; exit 1; }

# Free tier (M0) holds 512 MB; stop before a half-finished copy.
SOURCE_MONGO_URI="$SOURCE_MONGO_URI" node --input-type=module -e '
import dns from "node:dns"; import mongoose from "mongoose";
dns.setServers(["8.8.8.8", "1.1.1.1"]);
const c = await mongoose.createConnection(process.env.SOURCE_MONGO_URI, { serverSelectionTimeoutMS: 30000 }).asPromise();
const s = await c.db.stats();
const mb = (n) => (n / 1048576).toFixed(1);
console.log(`Source ${c.db.databaseName}: ${s.collections} collections, ${s.objects} docs, data ${mb(s.dataSize)} MB, indexes ${mb(s.indexSize)} MB`);
await c.close();
if (s.dataSize + s.indexSize > 480 * 1048576) { console.error("Too big for the free cluster (512 MB). Use a paid tier or copy fewer collections."); process.exit(2); }
'
TARGET_MONGO_URI="$TARGET" node scripts/migrate-mongo-cluster.js
