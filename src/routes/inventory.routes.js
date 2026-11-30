import { Router } from 'express';
import { db, runInTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { NEXT_RARITY, RARITY_ORDER, generateId, rollSkinAttributes } from '../utils/cs2.js';
import { formatInventoryItem } from '../utils/formatters.js';

const router = Router();
const QUICK_SELL_RATE = 0.85;
const TRADE_UP_REQUIRED_COUNT = 10;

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

router.post('/trade-up', (req, res, next) => {
  try {
    const rawIds = req.body?.inventoryItemIds;
    if (!Array.isArray(rawIds) || rawIds.length !== TRADE_UP_REQUIRED_COUNT) {
      return res.status(400).json({
        success: false,
        message: `Для контракта обмена необходимо ровно ${TRADE_UP_REQUIRED_COUNT} предметов`,
        code: 'INVALID_TRADE_UP',
      });
    }

    const uniqueIds = [...new Set(rawIds.map((id) => String(id).trim()).filter(Boolean))];
    if (uniqueIds.length !== TRADE_UP_REQUIRED_COUNT) {
      return res.status(400).json({
        success: false,
        message: 'Все 10 предметов в контракте должны быть уникальными',
        code: 'INVALID_TRADE_UP',
      });
    }

    const result = runInTransaction(() => {
      const placeholders = uniqueIds.map(() => '?').join(', ');
      const items = db
        .prepare(`SELECT * FROM inventory_items WHERE id IN (${placeholders}) AND user_id = ?`)
        .all(...uniqueIds, req.user.id);

      if (items.length !== TRADE_UP_REQUIRED_COUNT) {
        const err = new Error('Некоторые предметы не найдены в вашем инвентаре');
        err.statusCode = 404;
        err.code = 'ITEM_NOT_FOUND';
        throw err;
      }

      if (items.some((item) => Boolean(item.is_listed))) {
        const err = new Error('Нельзя использовать предметы, выставленные на маркетплейс');
        err.statusCode = 400;
        err.code = 'ALREADY_LISTED';
        throw err;
      }

      const rarities = new Set(items.map((item) => item.rarity));
      if (rarities.size !== 1) {
        const err = new Error('Все предметы в контракте должны иметь одинаковую редкость');
        err.statusCode = 400;
        err.code = 'MIXED_RARITY';
        throw err;
      }

      const sourceRarity = items[0].rarity;
      const targetRarity = NEXT_RARITY[sourceRarity];
      if (!targetRarity) {
        const err = new Error('Предметы редкости Covert и Gold нельзя обменять по контракту');
        err.statusCode = 400;
        err.code = 'INVALID_RARITY_FOR_TRADE_UP';
        throw err;
      }

      const targetPool = db
        .prepare(`
          SELECT DISTINCT skin_id, name, weapon, category, rarity, image, collection, min_price, max_price
          FROM case_contents
          WHERE rarity = ?
        `)
        .all(targetRarity);

      if (targetPool.length === 0) {
        const err = new Error('Нет доступных скинов следующей редкости для обмена');
        err.statusCode = 500;
        err.code = 'INTERNAL_ERROR';
        throw err;
      }

      const chosenSkin = targetPool[Math.floor(Math.random() * targetPool.length)];
      const rolled = rollSkinAttributes(chosenSkin);
      const newInvId = generateId('inv');
      const now = new Date().toISOString();

      db.prepare(`DELETE FROM inventory_items WHERE id IN (${placeholders}) AND user_id = ?`).run(
        ...uniqueIds,
        req.user.id
      );

      db.prepare(`
        INSERT INTO inventory_items (
          id, user_id, skin_id, skin_name, weapon, category, image, rarity, collection,
          condition, condition_full, float_val, pattern, stat_trak, price, obtained_at, source, is_listed, listing_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Trade-Up Contract', 0, NULL)
      `).run(
        newInvId,
        req.user.id,
        rolled.skin.skin_id,
        rolled.skin.name,
        rolled.skin.weapon,
        rolled.skin.category,
        rolled.skin.image,
        rolled.skin.rarity,
        rolled.skin.collection,
        rolled.condition,
        rolled.conditionFull,
        rolled.float,
        rolled.pattern,
        rolled.statTrak ? 1 : 0,
        rolled.price,
        now
      );

      const freshUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'trade_up', 0, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        req.user.id,
        freshUser.balance,
        `Контракт обмена: ${rolled.skin.name} (${rolled.condition})`,
        JSON.stringify({
          consumedItemIds: uniqueIds,
          fromRarity: sourceRarity,
          toRarity: targetRarity,
          wonSkinId: rolled.skin.skin_id,
          wonItemId: newInvId,
        }),
        now
      );

      const createdRow = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(newInvId);
      return formatInventoryItem(createdRow);
    });

    return res.json({
      success: true,
      wonSkin: result,
      data: { wonSkin: result },
      message: `Контракт выполнен! Получен скин ${result.skin.name}`,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/sell', (req, res, next) => {
  try {
    const result = runInTransaction(() => {
      const item = db
        .prepare('SELECT * FROM inventory_items WHERE id = ? AND user_id = ?')
        .get(req.params.id, req.user.id);

      if (!item) {
        const err = new Error('Предмет не найден в инвентаре');
        err.statusCode = 404;
        err.code = 'ITEM_NOT_FOUND';
        throw err;
      }

      if (item.is_listed) {
        const err = new Error('Нельзя быстро продать предмет, выставленный на маркетплейс');
        err.statusCode = 400;
        err.code = 'ALREADY_LISTED';
        throw err;
      }

      const payout = Math.max(1, Math.round(item.price * QUICK_SELL_RATE));
      const freshUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
      const newBalance = freshUser.balance + payout;
      const now = new Date().toISOString();

      db.prepare('DELETE FROM inventory_items WHERE id = ? AND user_id = ?').run(item.id, req.user.id);
      db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, req.user.id);

      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'quick_sell', ?, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        req.user.id,
        payout,
        newBalance,
        `Быстрая продажа: ${item.skin_name} (${item.condition})`,
        JSON.stringify({
          itemId: item.id,
          skinId: item.skin_id,
          skinName: item.skin_name,
          originalPrice: item.price,
          payout,
          rate: QUICK_SELL_RATE,
        }),
        now
      );

      return {
        itemId: item.id,
        soldPrice: payout,
        newBalance,
      };
    });

    return res.json({
      success: true,
      soldPrice: result.soldPrice,
      newBalance: result.newBalance,
      data: result,
      message: `Скин продан за ${result.soldPrice} монет`,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
