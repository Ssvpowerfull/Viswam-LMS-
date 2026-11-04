import mongoose from 'mongoose';

const contentSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    trim: true
  },
  type: {
    type: String,
    enum: ['TextBook', 'Workbook', 'Material', 'Video', 'Audio', 'Homework'],
    required: true
  },
  /** curriculum = books/PDFs; learning_path = YouTube only; ott = uploaded streams */
  contentChannel: {
    type: String,
    enum: ['curriculum', 'learning_path', 'ott'],
    default: 'curriculum',
  },
  maxStreamQuality: {
    type: String,
    enum: ['480p', '720p', '1080p'],
    default: '720p',
  },
  streamable: { type: Boolean, default: true },
  downloadable: { type: Boolean, default: false },
  board: {
    type: String,
    required: true,
    uppercase: true,
    trim: true,
    default: 'VISWAM_PREP',
  },
  productCode: {
    type: String,
    uppercase: true,
    trim: true,
  },
  stateName: {
    type: String,
    trim: true,
    default: ''
  },
  subject: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Subject',
    required: true
  },
  classNumber: {
    type: String,
    trim: true
  },
  /** Stable catalog sequence within subject/class/channel (survives delete + re-upload). */
  catalogOrder: {
    type: Number,
    default: 0,
  },
  topic: {
    type: String,
    trim: true
  },
  /** Super-admin Paths folder (custom topic per product). */
  pathTopicFolderId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'PathTopicFolder',
  },
  chapter: {
    type: String,
    trim: true
  },
  /** Practice category for Abacus videos (other programs leave this empty). */
  abacusCategory: {
    type: String,
    trim: true,
    default: '',
  },
  /** Practice level for Abacus videos (other programs leave this empty). */
  abacusLevel: {
    type: String,
    trim: true,
    default: '',
  },
  module: {
    type: String,
    trim: true
  },
  date: {
    type: Date,
    required: true
  },
  /** DigitalOcean Spaces URL for offline download (not Bunny CDN). */
  downloadUrl: {
    type: String,
    trim: true,
    default: '',
  },
  storageProvider: {
    type: String,
    trim: true,
    default: '',
  },
  storageKey: {
    type: String,
    trim: true,
    default: '',
  },
  /** Bunny Stream library video GUID for online playback. */
  streamVideoId: {
    type: String,
    trim: true,
    default: '',
  },
  /** Per-content delivery hint; school-level mode still governs access. */
  deliveryMode: {
    type: String,
    enum: ['download', 'stream', 'hybrid'],
    default: 'hybrid',
  },
  fileSizeBytes: {
    type: Number,
    default: 0,
  },
  fileUrl: {
    type: String,
    required: function() {
      return !this.fileUrls || this.fileUrls.length === 0;
    }
  },
  fileUrls: {
    type: [String],
    default: undefined
  },
  thumbnailUrl: {
    type: String
  },
  /** Optional sidecar subtitle file (WebVTT or SRT) for video content. Rendered
   * by the mobile/TV player as an overlay, so it works for direct MP4, HLS and
   * offline playback alike. Stored under /uploads/content/subtitles or cloud. */
  subtitleUrl: {
    type: String,
    trim: true,
  },
  /** BCP-47-ish language tag for the subtitle file, e.g. "en", "hi", "te". */
  subtitleLanguage: {
    type: String,
    trim: true,
    default: 'en',
  },
  duration: {
    type: Number, // in minutes (for videos)
    default: 0
  },
  size: {
    type: Number, // file size in bytes
    default: 0
  },
  isExclusive: {
    type: Boolean,
    default: true // All Vishwam Edu content is exclusive
  },
  createdBy: {
    type: String,
    enum: ['super-admin', 'teacher'],
    default: 'super-admin'
  },
  teacherId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Teacher',
    required: function() {
      return this.createdBy === 'teacher';
    }
  },
  superAdminUserId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null,
  },
  superAdminUsername: {
    type: String,
    trim: true,
    default: '',
  },
  isActive: {
    type: Boolean,
    default: true
  },
  views: {
    type: Number,
    default: 0
  },
  downloadCount: {
    type: Number,
    default: 0
  },
  deadline: {
    type: Date, // Deadline for homework submissions
    required: false
  },
  /** OTT publish window — immediate (default), one-time, or weekly recurring. */
  publishSchedule: {
    mode: {
      type: String,
      enum: ['immediate', 'once', 'weekly'],
      default: 'immediate',
    },
    publishAt: { type: Date },
    unpublishAt: { type: Date },
    weekly: {
      daysOfWeek: [{ type: Number, min: 0, max: 6 }],
      startTime: { type: String, trim: true },
      endTime: { type: String, trim: true },
      effectiveFrom: { type: Date },
      effectiveUntil: { type: Date },
      timezone: { type: String, trim: true, default: 'Asia/Kolkata' },
    },
  },
}, {
  timestamps: true
});

// Indexes for better performance
contentSchema.index({ board: 1 });
contentSchema.index({ subject: 1 });
contentSchema.index({ classNumber: 1 });
contentSchema.index({ type: 1 });
contentSchema.index({ board: 1, subject: 1 });
contentSchema.index({ board: 1, classNumber: 1 });
contentSchema.index({ isActive: 1 });
contentSchema.index({ isExclusive: 1 });
contentSchema.index({ teacherId: 1 });
contentSchema.index({ createdBy: 1 });
contentSchema.index({ contentChannel: 1 });
contentSchema.index({ pathTopicFolderId: 1 });
contentSchema.index({ subject: 1, isActive: 1, catalogOrder: 1, createdAt: 1 });
contentSchema.index({ productCode: 1, contentChannel: 1 });
contentSchema.index({ subject: 1, contentChannel: 1, classNumber: 1, catalogOrder: 1 });
contentSchema.index({ contentChannel: 1, 'publishSchedule.mode': 1 });

export default mongoose.model('Content', contentSchema);



