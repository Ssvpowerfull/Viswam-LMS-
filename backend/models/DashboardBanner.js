import mongoose from 'mongoose';

const dashboardBannerSchema = new mongoose.Schema(
  {
    /** Stable id for seeded defaults (welcome, eel, iit_prime, …). */
    sourceKey: {
      type: String,
      trim: true,
      lowercase: true,
      sparse: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    subtitle: {
      type: String,
      default: '',
      trim: true,
    },
    eyebrow: {
      type: String,
      default: '',
      trim: true,
    },
    ctaLabel: {
      type: String,
      default: '',
      trim: true,
    },
    ctaAction: {
      type: String,
      enum: ['open_paths', 'open_product', 'none'],
      default: 'open_paths',
    },
    productCode: {
      type: String,
      default: '',
      uppercase: true,
      trim: true,
    },
    gradientColors: {
      type: [String],
      default: ['#0B1F3A', '#153456', '#1e4a7a'],
    },
    bannerImageUrl: {
      type: String,
      default: '',
      trim: true,
    },
    /** Wider crop for desktop/EXE home carousel. Falls back to bannerImageUrl. */
    desktopBannerImageUrl: {
      type: String,
      default: '',
      trim: true,
    },
    icon: {
      type: String,
      default: 'school-outline',
      trim: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    audience: {
      type: String,
      enum: ['all', 'admin', 'teacher'],
      default: 'all',
    },
    includeFeaturedPrograms: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

dashboardBannerSchema.index({ isActive: 1, sortOrder: 1, audience: 1 });
dashboardBannerSchema.index({ sourceKey: 1 }, { unique: true, sparse: true });

export default mongoose.model('DashboardBanner', dashboardBannerSchema);
