import mongoose from 'mongoose';

/**
 * Expo push tokens for mobile devices (students / teachers / admins).
 * One user may have multiple devices.
 */
const pushDeviceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['student', 'teacher', 'admin', 'super-admin'],
      required: true,
      index: true,
    },
    expoPushToken: {
      type: String,
      required: true,
      trim: true,
    },
    platform: {
      type: String,
      enum: ['ios', 'android', 'web', 'unknown'],
      default: 'unknown',
    },
    appVersion: { type: String, default: '' },
    lastSeenAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'push_devices' },
);

pushDeviceSchema.index({ expoPushToken: 1 }, { unique: true });
pushDeviceSchema.index({ userId: 1, role: 1 });

export default mongoose.model('PushDevice', pushDeviceSchema);
