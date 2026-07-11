import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import { ensureAbacusOttSubjectId } from '../services/productCatalogService.js';

dotenv.config();
configureMongoDns();
await mongoose.connect(process.env.MONGO_URI);

const id = await ensureAbacusOttSubjectId('ABACUS', 'SJ1', '1');
console.log('Resolved SJ1 subject id:', id);

await mongoose.disconnect();
