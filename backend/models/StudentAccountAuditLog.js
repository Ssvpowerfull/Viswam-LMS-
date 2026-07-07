import mongoose from 'mongoose';

const studentAccountAuditLogSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    actorRole: {
      type: String,
      trim: true,
      default: '',
    },
    schoolAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true },
);

studentAccountAuditLogSchema.index({ schoolAdminId: 1, createdAt: -1 });
studentAccountAuditLogSchema.index({ studentId: 1, createdAt: -1 });
studentAccountAuditLogSchema.index({ action: 1, createdAt: -1 });

export default mongoose.model('StudentAccountAuditLog', studentAccountAuditLogSchema);
