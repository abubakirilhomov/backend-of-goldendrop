import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { formatNotification } from '../utils/notifications.js';

const router = Router();

// GET /api/notifications
router.get('/', requireAuth, (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
    .all(req.user.id, limit);

  const unreadRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id);

  res.json({
    success: true,
    notifications: rows.map(formatNotification),
    unreadCount: unreadRow?.cnt || 0,
  });
});

// PATCH /api/notifications/read
router.patch('/read', requireAuth, (req, res) => {
  const { ids } = req.body || {};
  let info;

  if (Array.isArray(ids) && ids.length > 0) {
    const cleanIds = ids.map(String);
    const placeholders = cleanIds.map(() => '?').join(',');
    info = db
      .prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND id IN (${placeholders}) AND is_read = 0`)
      .run(req.user.id, ...cleanIds);
  } else {
    info = db
      .prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0')
      .run(req.user.id);
  }

  const unreadRow = db
    .prepare('SELECT COUNT(*) AS cnt FROM notifications WHERE user_id = ? AND is_read = 0')
    .get(req.user.id);

  res.json({
    success: true,
    updated: info.changes || 0,
    unreadCount: unreadRow?.cnt || 0,
  });
});

export default router;
