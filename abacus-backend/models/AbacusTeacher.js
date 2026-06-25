import mongoose from 'mongoose';

const abacusTeacherSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    username: {
      type: String,
      trim: true,
      sparse: true,
      unique: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: { type: String, required: true },
    phone: { type: String, default: '' },
    category: { type: String, required: true, trim: true },
    level: { type: String, required: true, trim: true },
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AbacusSchool',
      required: true,
    },
    /** Primary school login (created with the school). Sees all teachers & students. */
    isSchoolLogin: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    lastLogin: { type: Date },
  },
  { timestamps: true, collection: 'abacus_teachers' },
);

abacusTeacherSchema.index({ username: 1 });
abacusTeacherSchema.index({ email: 1 });
abacusTeacherSchema.index({ schoolId: 1 });
abacusTeacherSchema.index({ schoolId: 1, isActive: 1 });

export default mongoose.model('AbacusTeacher', abacusTeacherSchema);
