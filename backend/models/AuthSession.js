import mongoose from 'mongoose';

/** One active login session per account — new login invalidates the previous JWT. */
const authSessionSchema = new mongoose.Schema(
  {
    accountKey: { type: String, required: true, unique: true, index: true },
    sessionId: { type: String, required: true },
    /** SkillHour TV receiver login. Does not replace the phone or desktop session. */
    receiverSessionId: { type: String, default: '' },
    updatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

export default mongoose.model('AuthSession', authSessionSchema);
