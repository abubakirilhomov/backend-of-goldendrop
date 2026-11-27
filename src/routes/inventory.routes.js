import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { RARITY_ORDER } from '../utils/cs2.js';
import { formatInventoryItem } from '../utils/formatters.js';

const router = Router();

router.use(requireAuth);

function parseListParam(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  return String(val)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

router.get('/', (req, res) => {
  const { weapon, rarity, condition, minPrice, maxPrice, statTrak, search, sort } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const perPage = Math.min(100, Math.max(1, Number(req.query.perPage) || 20));

  const conditions = ['user_id = ?'];
  const params = [req.user.id];

  if (weapon && weapon !== 'all') {
    conditions.push('weapon = ?');
    params.push(String(weapon));
  }

  const rarities = parseListParam(rarity);
  if (rarities.length > 0) {
    conditions.push(`rarity IN (${rarities.map(() => '?').join(', ')})`);
    params.push(...rarities);
  }

  const conds = parseListParam(condition);
  if (conds.length > 0) {
    conditions.push(`condition IN (${conds.map(() => '?').join(', ')})`);
    params.push(...conds);
  }

  if (minPrice !== undefined && minPrice !== '') {
    conditions.push('price >= ?');
    params.push(Number(minPrice));
  }

  if (maxPrice !== undefined && maxPrice !== '') {
    conditions.push('price <= ?');
    params.push(Number(maxPrice));
  }

  if (statTrak === 'true' || statTrak === '1') {
    conditions.push('stat_trak = 1');
  } else if (statTrak === 'false' || statTrak === '0') {
    conditions.push('stat_trak = 0');
  }

  if (search) {
    conditions.push('LOWER(skin_name) LIKE ?');
    params.push(`%${String(search).trim().toLowerCase()}%`);
  }

  const whereClause = conditions.join(' AND ');
  const allMatching = db.prepare(`SELECT * FROM inventory_items WHERE ${whereClause}`).all(...params);

  // Sort in JS for clean rarity ordering support
  allMatching.sort((a, b) => {
    switch (sort) {
      case 'price_asc':
        return a.price - b.price;
      case 'price_desc':
        return b.price - a.price;
      case 'rarity_desc':
        return (RARITY_ORDER[b.rarity] || 0) - (RARITY_ORDER[a.rarity] || 0);
      case 'name_asc':
        return a.skin_name.localeCompare(b.skin_name);
      case 'name_desc':
        return b.skin_name.localeCompare(a.skin_name);
      case 'date_desc':
      default:
        return b.obtained_at.localeCompare(a.obtained_at);
    }
  });

  const total = allMatching.length;
  const totalValue = allMatching.reduce((sum, item) => sum + item.price, 0);
  const offset = (page - 1) * perPage;
  const paged = allMatching.slice(offset, offset + perPage);

  res.json({
    success: true,
    data: paged.map(formatInventoryItem),
    totalValue,
    pagination: {
      page,
      perPage,
      total,
      totalPages: Math.max(1, Math.ceil(total / perPage)),
    },
  });
});

router.get('/:id', (req, res) => {
  const item = db
    .prepare('SELECT * FROM inventory_items WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);

  if (!item) {
    return res.status(404).json({
      success: false,
      message: 'Предмет не найден в инвентаре',
      code: 'ITEM_NOT_FOUND',
    });
  }

  res.json({
    success: true,
    data: formatInventoryItem(item),
  });
});

export default router;
