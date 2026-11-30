import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// GET /api/referrals
router.get('/', requireAuth, (req, res) => {
  let referralCode = req.user.referral_code;
  if (!referralCode) {
    referralCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    db.prepare('UPDATE users SET referral_code = ? WHERE id = ?').run(referralCode, req.user.id);
  }

  const invitedRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM users WHERE referred_by = ?')
    .get(req.user.id);

  const earnedRow = db
    .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE user_id = ? AND type = 'referral_bonus'")
    .get(req.user.id);

  res.json({
    success: true,
    referralCode,
    invitedCount: invitedRow?.cnt || 0,
    totalEarned: earnedRow?.total || 0,
  });
});

export default router;
