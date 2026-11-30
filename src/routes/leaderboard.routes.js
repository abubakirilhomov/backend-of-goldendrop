import { Router } from 'express';
import { db } from '../db/database.js';

const router = Router();

// GET /api/leaderboard?sort=inventory_value|cases_opened|best_drop&limit=20
router.get('/', (req, res) => {
  const { sort = 'inventory_value', limit = 20 } = req.query;
  const maxLimit = Math.min(100, Math.max(1, Number(limit) || 20));
  const sortKey = ['inventory_value', 'cases_opened', 'best_drop'].includes(String(sort))
    ? String(sort)
    : 'inventory_value';

  const rows = db
    .prepare(`
      SELECT
        u.id,
        u.username,
        u.avatar,
        u.cases_opened,
        u.total_drop_value,
        u.best_drop_json,
        COALESCE(SUM(ii.price), 0) AS inventory_value
      FROM users u
      LEFT JOIN inventory_items ii ON ii.user_id = u.id
      GROUP BY u.id
    `)
    .all();

  const entries = rows.map((row) => {
    let bestDrop = null;
    if (row.best_drop_json) {
      try {
        bestDrop = JSON.parse(row.best_drop_json);
      } catch {
        bestDrop = null;
      }
    }
    return {
      id: row.id,
      username: row.username,
      avatar: row.avatar,
      casesOpened: row.cases_opened,
      totalDropValue: row.total_drop_value,
      inventoryValue: row.inventory_value,
      bestDrop,
    };
  });

  entries.sort((a, b) => {
    if (sortKey === 'cases_opened') {
      return b.casesOpened - a.casesOpened || b.inventoryValue - a.inventoryValue;
    }
    if (sortKey === 'best_drop') {
      return (b.bestDrop?.price || 0) - (a.bestDrop?.price || 0) || b.inventoryValue - a.inventoryValue;
    }
    return b.inventoryValue - a.inventoryValue || b.casesOpened - a.casesOpened;
  });

  const leaderboard = entries.slice(0, maxLimit).map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
  }));

  res.json({
    success: true,
    sort: sortKey,
    leaderboard,
  });
});

export default router;
