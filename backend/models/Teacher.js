import mongoose from 'mongoose';
import { VALID_SCHOOL_BOARDS } from '../constants/boards.js';

const teacherSchema = new mongoose.Schema({
  fullName: {
    type: String,
    required: true,
    trim: true
  },
  username: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  email: {
    type: String,
    required: false,
    lowercase: true,
    trim: true,
  },
  password: {
    type: String,
    required: true
  },
  phone: {
    type: String,
    default: ''
  },
  department: {
    type: String,
    default: ''
  },
  school: {
    type: String,
    default: ''
  },
  board: {
    type: String,
    enum: VALID_SCHOOL_BOARDS,
    uppercase: true,
    default: 'ASLI_EXCLUSIVE_SCHOOLS'
  },
  qualifications: {
    type: String,
    default: ''
  },
  subjects: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Subject'
  }],
  assignedClassIds: [String],
  /** Structured class + subject assignments for dashboards. */
  assignments: [{
    classId: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' },
  }],
  /** Product licenses for this teacher (subset of school license). */
  productAssignments: [{
    productCode: { type: String, uppercase: true, trim: true, required: true },
    classLicenses: [{
      classNumber: { type: String, trim: true, required: true },
      subjects: { type: [String], default: [] },
    }],
  }],
  role: {
    type: String,
    default: 'teacher'
  },
  adminId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  isActive: {
    type: Boolean,
    default: true
  },
  lastLogin: {
    type: Date,
  },
  createdAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Pre-save hook to handle null board values (enum doesn't accept null)
teacherSchema.pre('validate', function () {
  if (this.email == null || !String(this.email).trim()) {
    this.email = undefined;
  }
});

teacherSchema.pre('save', function(next) {
  this.updatedAt = new Date();
  if (this.board === null || this.board === '' || this.board === undefined) {
    this.board = undefined;
  }
  if (this.email == null || !String(this.email).trim()) {
    this.email = undefined;
  }
  next();
});

// Create indexes for better performance
teacherSchema.index({ username: 1 });
// Optional contact email — non-unique sparse (many accounts have no email).
teacherSchema.index({ email: 1 }, { sparse: true, unique: false, name: 'email_1_sparse' });
teacherSchema.index({ adminId: 1 });
teacherSchema.index({ isActive: 1 });
teacherSchema.index({ adminId: 1, isActive: 1 }); // Compound for admin's active teachers

const Teacher = mongoose.model('Teacher', teacherSchema);

export default Teacher;