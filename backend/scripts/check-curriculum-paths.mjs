import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { configureMongoDns } from '../config/mongo-dns.js';
import Content from '../models/Content.js';

dotenv.config();
configureMongoDns();
await mongoose.connect(process.env.MONGO_URI);

const curriculum = await Content.find({
  contentChannel: 'curriculum',
  isActive: { $ne: false },
})
  .select('title type productCode contentChannel pathTopicFolderId subject')
  .limit(30)
  .lean();

const noChannel = await Content.find({
  $or: [
    { contentChannel: { $exists: false } },
    { contentChannel: null },
    { contentChannel: '' },
  ],
  type: { $in: ['TextBook', 'Workbook', 'Guide', 'PDF'] },
  isActive: { $ne: false },
})
  .select('title type productCode contentChannel')
  .limit(30)
  .lean();

const pdfTypes = await Content.aggregate([
  { $match: { isActive: { $ne: false }, type: { $in: ['TextBook', 'Workbook', 'Guide', 'PDF'] } } },
  { $group: { _id: '$contentChannel', count: { $sum: 1 } } },
]);

const totalCurriculum = await Content.countDocuments({
  contentChannel: 'curriculum',
  isActive: { $ne: false },
});

console.log('Total curriculum channel:', totalCurriculum);
console.log('Sample curriculum:', JSON.stringify(curriculum.slice(0, 8), null, 2));
console.log('No-channel PDF-like:', noChannel.length);
console.log('Sample no channel:', JSON.stringify(noChannel.slice(0, 8), null, 2));
console.log('PDF types by channel:', pdfTypes);

await mongoose.disconnect();
