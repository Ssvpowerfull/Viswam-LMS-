import mongoose from 'mongoose';

/** Whether schools may see State and National ranks for one test report
 * (Test Name + Program + Class + Stream). Both stay hidden until Super Admin
 * releases them, because schools finish scanning at different times. */
const omrRankReleaseSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    stateReleased: { type: Boolean, default: false },
    nationalReleased: { type: Boolean, default: false },
    stateReleasedAt: { type: Date },
    nationalReleasedAt: { type: Date },
  },
  { timestamps: true },
);

export default mongoose.model('OmrRankRelease', omrRankReleaseSchema);
