import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import User from './models/User.js';

const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27018/viswam_preview';

async function main() {
  await mongoose.connect(MONGO_URI);
  console.log('Connected to', MONGO_URI);

  const username = 'previewadmin';
  const password = 'Preview123!';
  const hashed = await bcrypt.hash(password, 12);

  let admin = await User.findOne({ username });
  if (admin) {
    console.log('previewadmin already exists, updating license fields...');
    admin.password = hashed;
    admin.productCodes = ['TESTBOOK'];
    admin.primaryProductCode = 'TESTBOOK';
    admin.productAssignments = [
      { productCode: 'TESTBOOK', classesFrom: '1', classesTo: '12', maxStrength: 50 },
    ];
    admin.isActive = true;
    await admin.save();
  } else {
    admin = await User.create({
      username,
      password: hashed,
      fullName: 'Preview Admin (TEST)',
      role: 'admin',
      isActive: true,
      schoolName: 'Preview Test School',
      productCodes: ['TESTBOOK'],
      primaryProductCode: 'TESTBOOK',
      productAssignments: [
        { productCode: 'TESTBOOK', classesFrom: '1', classesTo: '12', maxStrength: 50 },
      ],
    });
    console.log('Created previewadmin');
  }

  console.log('--- Preview admin login ---');
  console.log('username:', username);
  console.log('password:', password);
  console.log('id:', String(admin._id));

  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
