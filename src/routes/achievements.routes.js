import { Router } from 'express';
import { db, runInTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { generateId } from '../utils/cs2.js';

const router = Router();

function getUserMetricCounts(user) {
  const txnRows = db
    .prepare(
      "SELECT type, COUNT(*) AS cnt FROM transactions WHERE user_id = ? AND type IN ('market_buy', 'battle_win', 'upgrade') GROUP BY type"
    )
    .all(user.id);

  const counts = {
    cases_opened: user.cases_opened || 0,
    market_buy: 0,
    battle_win: 0,
    upgrade: 0,
  };

  for (const row of txnRows) {
    counts[row.type] = row.cnt;
  }
  return counts;
}

// GET /api/achievements
router.get('/', requireAuth, (req, res) => {
  const all = db.prepare('SELECT * FROM achievements ORDER BY reward ASC').all();
  const claimedRows = db
    .prepare('SELECT achievement_id, claimed_at FROM user_achievements WHERE user_id = ?')
    .all(req.user.id);
  const claimedMap = new Map(claimedRows.map((r) => [r.achievement_id, r.claimed_at]));
  const metrics = getUserMetricCounts(req.user);

  const achievements = all.map((ach) => {
    const rawProgress = metrics[ach.metric] || 0;
    const progress = Math.min(ach.target, rawProgress);
    const claimedAt = claimedMap.get(ach.id) || null;
    return {
      id: ach.id,
      code: ach.code,
      title: ach.title,
      description: ach.description,
      reward: ach.reward,
      target: ach.target,
      progress,
      unlocked: rawProgress >= ach.target,
      claimed: Boolean(claimedAt),
      claimedAt,
    };
  });

  res.json({ success: true, achievements });
});

// POST /api/achievements/:id/claim
router.post('/:id/claim', requireAuth, (req, res) => {
  try {
    const result = runInTransaction(() => {
      const ach = db.prepare('SELECT * FROM achievements WHERE id = ?').get(req.params.id);
      if (!ach) {
        const err = new Error('Достижение не найдено');
        err.statusCode = 404;
        err.code = 'ACHIEVEMENT_NOT_FOUND';
        throw err;
      }

      const existing = db
        .prepare('SELECT id FROM user_achievements WHERE user_id = ? AND achievement_id = ?')
        .get(req.user.id, ach.id);

      if (existing) {
        const err = new Error('Награда за это достижение уже получена');
        err.statusCode = 409;
        err.code = 'ALREADY_CLAIMED';
        throw err;
      }

      const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      const metrics = getUserMetricCounts(freshUser);
      const currentProgress = metrics[ach.metric] || 0;

      if (currentProgress < ach.target) {
        const err = new Error('Условия достижения ещё не выполнены');
        err.statusCode = 400;
        err.code = 'ACHIEVEMENT_LOCKED';
        throw err;
      }

      const now = new Date().toISOString();
      const newBalance = freshUser.balance + ach.reward;

      db.prepare(`
        INSERT INTO user_achievements (id, user_id, achievement_id, claimed_at)
        VALUES (?, ?, ?, ?)
      `).run(generateId('ua'), req.user.id, ach.id, now);

      db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, req.user.id);

      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'achievement_reward', ?, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        req.user.id,
        ach.reward,
        newBalance,
        `Награда за достижение: ${ach.title}`,
        JSON.stringify({ achievementId: ach.id, code: ach.code }),
        now
      );

      return { achievementId: ach.id, reward: ach.reward, balance: newBalance };
    });

    res.json({ success: true, ...result });
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({
        success: false,
        message: err.message,
        code: err.code,
      });
    }
    throw err;
  }
});

export default router;
