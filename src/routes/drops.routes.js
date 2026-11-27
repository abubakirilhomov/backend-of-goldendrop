import { Router } from 'express';
import { db } from '../db/database.js';
import { formatLiveDrop } from '../utils/formatters.js';

const router = Router();

router.get('/drops/live', (_req, res) => {
  const rows = db
    .prepare('SELECT * FROM live_drops ORDER BY dropped_at DESC LIMIT 20')
    .all();

  res.json({
    success: true,
    data: rows.map(formatLiveDrop),
  });
});

router.get('/drops/best', (_req, res) => {
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const rows = db
    .prepare('SELECT * FROM live_drops WHERE dropped_at >= ? ORDER BY price DESC LIMIT 10')
    .all(since);

  const fallback =
    rows.length > 0
      ? rows
      : db.prepare('SELECT * FROM live_drops ORDER BY price DESC LIMIT 10').all();

  res.json({
    success: true,
    data: fallback.map(formatLiveDrop),
  });
});

router.get('/stats', (_req, res) => {
  const casesStats = db.prepare('SELECT COALESCE(SUM(cases_opened), 0) AS total FROM users').get();
  const marketStats = db
    .prepare("SELECT COUNT(*) AS total FROM market_listings WHERE status = 'active'")
    .get();
  const usersStats = db.prepare('SELECT COUNT(*) AS total FROM users').get();

  res.json({
    success: true,
    data: {
      casesOpened: casesStats.total,
      marketListings: marketStats.total,
      registeredUsers: usersStats.total,
      onlineUsers: Math.max(12, usersStats.total * 3 + 42),
    },
  });
});

export default router;
