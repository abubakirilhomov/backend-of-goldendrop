import { Router } from 'express';
import { db } from '../db/database.js';
import { formatLiveDrop } from '../utils/formatters.js';
import { addSseClient, getOnlineConnectionsCount } from '../utils/dropStream.js';

const router = Router();

router.get('/drops/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ status: 'ok', onlineUsers: getOnlineConnectionsCount() + 1 })}\n\n`);

  const removeClient = addSseClient(res);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      removeClient();
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    removeClient();
  });
});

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
      onlineUsers: getOnlineConnectionsCount(),
    },
  });
});

export default router;
