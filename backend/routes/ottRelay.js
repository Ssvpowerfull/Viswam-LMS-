import express from 'express';
import { verifyToken } from '../middleware/auth.js';
import { issueRelayTicket } from '../services/ottRelayHost.js';

const router = express.Router();

router.post('/relay/ticket', verifyToken, async (req, res) => {
  try {
    const data = await issueRelayTicket(req.user);
    res.json({ success: true, data });
  } catch (err) {
    res.status(err.status || 400).json({
      success: false,
      message: err.message,
      code: err.code,
    });
  }
});

export default router;
