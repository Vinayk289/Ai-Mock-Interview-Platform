import mongoose from 'mongoose';

const interviewSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  role: { type: String, required: true },
  experienceLevel: { type: String, required: true },
  type: { type: String, default: 'Technical' }, // Technical, HR, Mixed, Verbal
  resumeText: { type: String, default: '' },
  history: [
    {
      role: { type: String, enum: ['ai', 'user', 'feedback', 'system'], required: true },
      content: { type: String, required: true }
    }
  ],
  overallScore: { type: Number, default: 0 },
  technicalScore: { type: Number, default: 0 },
  communicationScore: { type: Number, default: 0 },
  strengths: [String],
  weaknesses: [String],
  feedbackData: { type: Object, default: {} },
  completed: { type: Boolean, default: false }
}, { timestamps: true });

export default mongoose.model('Interview', interviewSchema);
