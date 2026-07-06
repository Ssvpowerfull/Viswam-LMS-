import mongoose from 'mongoose';

const platformReleaseSchema = new mongoose.Schema(
  {
    latestVersion: { type: String, default: '1.0.0' },
    minimumVersion: { type: String, default: '1.0.0' },
    forceUpdate: { type: Boolean, default: false },
    updateUrl: { type: String, default: '' },
    message: {
      type: String,
      default: 'A new version is available. Please update to continue using the app.',
    },
  },
  { _id: false },
);

const appReleaseConfigSchema = new mongoose.Schema(
  {
    singletonKey: { type: String, default: 'default', unique: true },
    android: { type: platformReleaseSchema, default: () => ({}) },
    ios: { type: platformReleaseSchema, default: () => ({}) },
    desktop: { type: platformReleaseSchema, default: () => ({}) },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export default mongoose.model('AppReleaseConfig', appReleaseConfigSchema);
