import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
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
  fullName: {
    type: String,
    required: true,
    trim: true
  },
  role: {
    type: String,
    enum: ['student', 'teacher', 'admin', 'super-admin'],
    default: 'student'
  },
  isActive: {
    type: Boolean,
    default: true
  },
  lastLogin: {
    type: Date
  },
  classNumber: {
    type: String,
    default: 'Unassigned'
  },
  /** School-assigned roll number, used to match scanned OMR sheets to a student within their school. */
  rollNumber: {
    type: String,
    trim: true,
    uppercase: true,
    default: '',
  },
  phone: {
    type: String,
    default: ''
  },
  age: {
    type: Number,
    min: 1,
    max: 120,
    default: 18
  },
  educationStream: {
    type: String,
    trim: true,
    default: ''
  },
  targetExam: {
    type: String,
    trim: true,
    default: ''
  },
  profilePhoto: {
    type: String,
    default: ''
  },
  registrationNumber: {
    type: String,
    trim: true,
    uppercase: true,
  },
  firstLogin: {
    type: Boolean,
    default: false,
  },
  profileCompleted: {
    type: Boolean,
    default: false,
  },
  temporaryPassword: {
    type: Boolean,
    default: false,
  },
  generatedAt: {
    type: Date,
    default: null,
  },
  generatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  firstLoginAt: {
    type: Date,
    default: null,
  },
  profileCompletedAt: {
    type: Date,
    default: null,
  },
  passwordChangedAt: {
    type: Date,
    default: null,
  },
  parentPhone: {
    type: String,
    trim: true,
    default: '',
  },
  permissions: {
    type: [String],
    default: []
  },
  /** Delegated super-admin: allowed module ids; empty = full access (owner). */
  superAdminModules: {
    type: [String],
    default: undefined,
  },
  isSuperAdminOwner: {
    type: Boolean,
    default: false,
  },
  createdBySuperAdminId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  createdBySuperAdminUsername: {
    type: String,
    trim: true,
    default: '',
  },
  details: {
    type: String,
    default: ''
  },
  assignedAdmin: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  /** Link to schools collection (canonical school profile) */
  schoolId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'School',
    default: null,
  },
  assignedTeacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Teacher',
    default: null
  },
  // Class assigned to student (references Class model)
  assignedClass: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Class',
    default: null
  },
  // Subjects assigned to student by admin
  assignedSubjects: [{
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Subject'
  }],
  /** @deprecated Legacy storage — mirrors primary product for old queries */
  board: {
    type: String,
    uppercase: true,
    trim: true,
    default: 'ASLI_EXCLUSIVE_SCHOOLS',
    required: false,
  },
  curriculumBoard: {
    type: String,
    uppercase: true,
    trim: true,
    required: false,
  },
  /** Active products for this school admin (codes from Product catalog) */
  productCodes: {
    type: [String],
    default: [],
  },
  primaryProductCode: {
    type: String,
    uppercase: true,
    trim: true,
    default: 'VISWAM_PREP',
  },
  productAssignments: {
    type: [
      {
        productCode: { type: String, uppercase: true, trim: true },
        classesFrom: { type: String, trim: true, default: '' },
        classesTo: { type: String, trim: true, default: '' },
        maxStrength: { type: Number, min: 1, default: 1 },
      },
    ],
    default: [],
  },
  /** Per-student product, class/level and subject/category access. */
  studentProductAssignments: {
    type: [{
      productCode: { type: String, uppercase: true, trim: true, required: true },
      classLicenses: [{
        classNumber: { type: String, trim: true, required: true },
        subjects: { type: [String], default: [] },
      }],
    }],
    // Missing means a legacy single-product enrollment; [] explicitly revokes access.
    default: undefined,
  },
  /** Legacy enrollment product; used only until explicit student assignments are saved. */
  licensedProductCode: {
    type: String,
    uppercase: true,
    trim: true,
  },
  isAsliPrepExclusive: {
    type: Boolean,
    default: false
  },
  // School name for admins
  schoolName: {
    type: String,
    trim: true,
    default: ''
  },
  schoolCode: {
    type: String,
    uppercase: true,
    trim: true,
    default: '',
  },
  // School logo URL for admins
  schoolLogo: {
    type: String,
    trim: true,
    default: ''
  },
  // Contact person for admins
  contactPerson: {
    type: String,
    trim: true,
    default: ''
  },
  secondaryContactPerson: {
    type: String,
    trim: true,
    default: ''
  },
  secondaryContactPhone: {
    type: String,
    trim: true,
    default: ''
  },
  // Place/City for admins
  place: {
    type: String,
    trim: true,
    default: ''
  },
  // PIN code for admins
  pin: {
    type: String,
    trim: true,
    default: ''
  },
  // Extended school profile (admin / school onboarding)
  schoolDetails: {
    type: {
      doorNo: { type: String, trim: true, default: '' },
      street: { type: String, trim: true, default: '' },
      area: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
      district: { type: String, trim: true, default: '' },
      state: { type: String, trim: true, default: '' },
      medium: { type: String, trim: true, default: '' },
      classesFrom: { type: String, trim: true, default: '' },
      classesTo: { type: String, trim: true, default: '' },
      totalStrength: { type: String, trim: true, default: '' },
      schoolType: { type: String, trim: true, default: '' },
      photos: { type: [String], default: [] }
    },
    default: () => ({})
  },
  // Overall progress for students (calculated from exam and learning path progress)
  overallProgress: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  // Last time overall progress was updated
  overallProgressUpdatedAt: {
    type: Date
  },
  // Study streak (Phase 3.3d)
  studyStreak: {
    current: { type: Number, default: 0 },
    longest: { type: Number, default: 0 },
    lastActiveDate: { type: String, default: '' } // YYYY-MM-DD in IST
  },
  // Persisted gamification (XP, coins, badges)
  gamification: {
    xp: { type: Number, default: 0, min: 0 },
    coins: { type: Number, default: 0, min: 0 },
    badges: { type: [String], default: [] },
    quizzesPassed: { type: Number, default: 0, min: 0 },
    videosCompleted: { type: Number, default: 0, min: 0 },
  }
}, {
  timestamps: true
});

// Pre-save hook to handle null board values (enum doesn't accept null)
userSchema.pre('save', function(next) {
  // Convert null/undefined/empty string to undefined so enum validation is skipped
  if (this.board === null || this.board === '' || this.board === undefined) {
    this.board = undefined;
  }
  if (!this.email || !String(this.email).trim()) {
    this.email = undefined;
  }
  if (!this.registrationNumber || !String(this.registrationNumber).trim()) {
    this.registrationNumber = undefined;
  }
  next();
});

// Index for better performance
userSchema.index({ role: 1 });
userSchema.index({ assignedAdmin: 1 });
userSchema.index({ schoolId: 1 });
userSchema.index({ role: 1, assignedAdmin: 1 }); // Compound index for role + admin queries
userSchema.index({ board: 1 });
userSchema.index({ role: 1, board: 1 }); // Compound index for role + board queries
userSchema.index({ role: 1, isActive: 1 }); // For active user queries
userSchema.index({ role: 1, assignedAdmin: 1, isActive: 1 }); // Compound for admin's active students
userSchema.index({ assignedClass: 1 }); // For class-based queries
userSchema.index({ assignedAdmin: 1, rollNumber: 1 }); // OMR roll-number lookup within a school
userSchema.index({ username: 1 });
userSchema.index({ registrationNumber: 1 }, { unique: true, sparse: true });
userSchema.index({ assignedAdmin: 1, generatedAt: -1 });
// Optional contact email — non-unique sparse (many accounts have no email).
userSchema.index({ email: 1 }, { sparse: true, unique: false, name: 'email_1_sparse' });

export default mongoose.model('User', userSchema);
