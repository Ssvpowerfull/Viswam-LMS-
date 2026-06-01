import express from 'express';
import mongoose from 'mongoose';
import { verifyToken } from '../middleware/auth.js';
import UserProgress from '../models/UserProgress.js';
import ExamResult from '../models/ExamResult.js';
const router = express.Router();

const safeObjectId = (id) => {
  try {
    return new mongoose.Types.ObjectId(String(id));
  } catch (_) {
    return null;
  }
};

router.post(
  '/student/ai-practice/submit',
  verifyToken,
  async (req, res) => {
    try {
      const userId = safeObjectId(req.userId);
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Invalid user.' });
      }
      const {
        toolType,
        subject,
        topic,
        subTopic,
        classNumber,
        questionId,
        isCorrect,
        timeSpentSec,
        contentId,
      } = req.body || {};

      if (!subject || !topic) {
        return res.status(400).json({
          success: false,
          message: 'subject and topic are required.',
        });
      }

      const correct = Boolean(isCorrect);
      const time = Number(timeSpentSec || 0);

      const contentObjectId = contentId ? safeObjectId(contentId) : null;
      let progressDoc = await UserProgress.findOne({
        userId,
        subject,
        topic,
      });
      if (!progressDoc) {
        progressDoc = new UserProgress({
          userId,
          subject,
          topic,
          subTopic: subTopic || '',
          toolType: toolType || '',
          classNumber: classNumber || '',
          contentId: contentObjectId || undefined,
        });
      }

      const newAttempts = (progressDoc.attempts || 0) + 1;
      const newCorrect = (progressDoc.correctCount || 0) + (correct ? 1 : 0);
      const accuracyPct = newAttempts > 0 ? Math.round((newCorrect / newAttempts) * 100) : 0;

      progressDoc.attempts = newAttempts;
      progressDoc.correctCount = newCorrect;
      progressDoc.subTopic = subTopic || progressDoc.subTopic || '';
      progressDoc.toolType = toolType || progressDoc.toolType || '';
      progressDoc.classNumber = classNumber || progressDoc.classNumber || '';
      progressDoc.timeSpent = (progressDoc.timeSpent || 0) + (time > 0 ? time : 0);
      progressDoc.score = accuracyPct;
      const computedProgress = Math.min(100, Math.round((newAttempts / 5) * 50 + accuracyPct * 0.5));
      progressDoc.progress = Math.max(progressDoc.progress || 0, computedProgress);
      progressDoc.completed = progressDoc.progress >= 80 && accuracyPct >= 70;
      progressDoc.lastAccessed = new Date();
      if (questionId) progressDoc.lastQuestionId = String(questionId);
      if (contentObjectId && !progressDoc.contentId) progressDoc.contentId = contentObjectId;

      await progressDoc.save();

      res.json({
        success: true,
        progress: {
          subject,
          topic,
          subTopic: subTopic || '',
          attempts: newAttempts,
          correctCount: newCorrect,
          accuracyPct,
          progressPercent: progressDoc.progress,
          completed: progressDoc.completed,
        },
      });
    } catch (err) {
      console.error('ai-practice/submit error:', err);
      res.status(500).json({ success: false, message: 'Failed to record practice attempt.' });
    }
  }
);

router.get(
  '/student/ai-practice/progress',
  verifyToken,
  async (req, res) => {
    try {
      const userId = safeObjectId(req.userId);
      if (!userId) {
        return res.status(401).json({ success: false, message: 'Invalid user.' });
      }
      const rows = await UserProgress.find({ userId })
        .sort({ lastAccessed: -1 })
        .limit(100)
        .lean();
      res.json({ success: true, progress: rows });
    } catch (err) {
      res.status(500).json({ success: false, message: 'Failed to fetch progress.' });
    }
  }
);

export default router;
