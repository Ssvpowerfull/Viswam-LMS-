import mongoose from 'mongoose';

// A school-supplied roster is independent of student login accounts.
const student = new mongoose.Schema({
  rollNumber: { type: String, required: true },
  studentName: { type: String, required: true },
  classNumber: { type: String, required: true },
  section: { type: String, default: '' },
  programme: { type: String, default: '' },
}, { _id: false });

const schema = new mongoose.Schema({
  schoolAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  schoolName: { type: String, default: '' },
  state: { type: String, default: '' },
  students: { type: [student], default: [] },
  sourceFileName: { type: String, default: '' },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId },
  uploadedAt: { type: Date },
  updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true, optimisticConcurrency: true });

export default mongoose.model('OmrRoster', schema);
