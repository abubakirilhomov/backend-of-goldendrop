import { Router } from 'express';
import { db, runInTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { generateId, rollCaseItem } from '../utils/cs2.js';
import { formatCase, formatInventoryItem, formatLiveDrop } from '../utils/formatters.js';
import { broadcastLiveDrop } from '../utils/dropStream.js';

const router = Router();
const caseOpenLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  message: 'Слишком частые открытия кейсов. Подождите немного.',
});

function openCasesForUser(userId, caseRow, contents, count) {
  const totalCost = caseRow.price * count;

  return runInTransaction(() => {
    const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (freshUser.balance < totalCost) {
      const missing = totalCost - freshUser.balance;
      const err = new Error(`Недостаточно средств. Пополните баланс на ${missing} монет`);
      err.statusCode = 400;
      err.code = 'INSUFFICIENT_BALANCE';
      throw err;
    }

    let currentBalance = freshUser.balance - totalCost;
    const now = new Date().toISOString();

    // Record case_open transaction
    db.prepare(`
      INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
      VALUES (?, ?, 'case_open', ?, ?, ?, ?, ?)
    `).run(
      generateId('txn'),
      userId,
      -totalCost,
      currentBalance,
      count > 1 ? `Открытие ${caseRow.name} (x${count})` : `Открытие ${caseRow.name}`,
      JSON.stringify({ caseId: caseRow.id, caseName: caseRow.name, count }),
      now
    );

    const wonSkins = [];
    const newDrops = [];
    let totalDropValue = 0;
    let currentBestDrop = freshUser.best_drop_json ? JSON.parse(freshUser.best_drop_json) : null;

    const insertInv = db.prepare(`
      INSERT INTO inventory_items (
        id, user_id, skin_id, skin_name, weapon, category, image, rarity, collection,
        condition, condition_full, float_val, pattern, stat_trak, price, obtained_at, source, is_listed, listing_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL)
    `);

    const insertTxn = db.prepare(`
      INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
      VALUES (?, ?, 'case_drop', 0, ?, ?, ?, ?)
    `);

    const insertDrop = db.prepare(`
      INSERT INTO live_drops (
        id, user_id, username, avatar, skin_id, skin_name, skin_image, rarity, condition, case_name, price, dropped_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < count; i++) {
      const rolled = rollCaseItem(contents);
      const invId = generateId('inv');

      insertInv.run(
        invId,
        userId,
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
        now,
        caseRow.name
      );

      insertTxn.run(
        generateId('txn'),
        userId,
        currentBalance,
        `Дроп: ${rolled.skin.name} (${rolled.condition})`,
        JSON.stringify({
          skinId: rolled.skin.skin_id,
          skinName: rolled.skin.name,
          rarity: rolled.skin.rarity,
          price: rolled.price,
        }),
        now
      );

      const dropId = generateId('drop');
      insertDrop.run(
        dropId,
        userId,
        freshUser.username,
        freshUser.avatar,
        rolled.skin.skin_id,
        rolled.skin.name,
        rolled.skin.image,
        rolled.skin.rarity,
        rolled.condition,
        caseRow.name,
        rolled.price,
        now
      );

      const invRow = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(invId);
      const dropRow = db.prepare('SELECT * FROM live_drops WHERE id = ?').get(dropId);
      wonSkins.push(formatInventoryItem(invRow));
      if (dropRow) {
        newDrops.push(formatLiveDrop(dropRow));
      }
      totalDropValue += rolled.price;

      if (!currentBestDrop || rolled.price > currentBestDrop.value) {
        currentBestDrop = {
          skinId: rolled.skin.skin_id,
          name: rolled.skin.name,
          value: rolled.price,
          rarity: rolled.skin.rarity,
        };
      }
    }

    db.prepare(`
      UPDATE users
      SET balance = ?,
          cases_opened = cases_opened + ?,
          total_drop_value = total_drop_value + ?,
          best_drop_json = ?
      WHERE id = ?
    `).run(
      currentBalance,
      count,
      totalDropValue,
      currentBestDrop ? JSON.stringify(currentBestDrop) : null,
      userId
    );

    return {
      wonSkins,
      newDrops,
      totalValue: totalDropValue,
      newBalance: currentBalance,
    };
  });
}

router.get('/', (req, res) => {
  const { category, priceRange, search } = req.query;
  const conditions = [];
  const params = [];

  if (category && category !== 'all') {
    conditions.push('category = ?');
    params.push(String(category));
  }

  if (priceRange === 'cheap') {
    conditions.push('price <= 400');
  } else if (priceRange === 'medium') {
    conditions.push('price > 400 AND price <= 1000');
  } else if (priceRange === 'expensive') {
    conditions.push('price > 1000');
  }

  if (search) {
    conditions.push('LOWER(name) LIKE ?');
    params.push(`%${String(search).trim().toLowerCase()}%`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const cases = db.prepare(`SELECT * FROM cases ${whereClause} ORDER BY price ASC`).all(...params);

  const contentsStmt = db.prepare('SELECT * FROM case_contents WHERE case_id = ?');
  const formatted = cases.map((c) => formatCase(c, contentsStmt.all(c.id)));

  res.json({
    success: true,
    data: formatted,
  });
});

router.get('/:id', (req, res) => {
  const caseRow = db.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
  if (!caseRow) {
    return res.status(404).json({
      success: false,
      message: 'Кейс не найден',
      code: 'CASE_NOT_FOUND',
    });
  }

  const contents = db.prepare('SELECT * FROM case_contents WHERE case_id = ?').all(caseRow.id);
  res.json({
    success: true,
    data: formatCase(caseRow, contents),
  });
});

router.post('/:id/open', requireAuth, caseOpenLimiter, (req, res, next) => {
  try {
    const caseRow = db.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
    if (!caseRow) {
      return res.status(404).json({
        success: false,
        message: 'Кейс не найден',
        code: 'CASE_NOT_FOUND',
      });
    }

    const contents = db.prepare('SELECT * FROM case_contents WHERE case_id = ?').all(caseRow.id);
    if (contents.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Кейс пуст',
        code: 'EMPTY_CASE',
      });
    }

    const result = openCasesForUser(req.user.id, caseRow, contents, 1);
    for (const drop of result.newDrops) {
      broadcastLiveDrop(drop);
    }
    const wonSkin = result.wonSkins[0];

    res.json({
      success: true,
      wonSkin,
      newBalance: result.newBalance,
      data: {
        wonSkin,
        newBalance: result.newBalance,
      },
    });
  } catch (err) {
    next(err);
  }
});

router.post('/:id/open-multi', requireAuth, caseOpenLimiter, (req, res, next) => {
  try {
    const count = Number(req.body?.count);
    if (!Number.isInteger(count) || count < 1 || count > 10) {
      return res.status(400).json({
        success: false,
        message: 'Количество открытий должно быть от 1 до 10',
        code: 'INVALID_COUNT',
      });
    }

    const caseRow = db.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
    if (!caseRow) {
      return res.status(404).json({
        success: false,
        message: 'Кейс не найден',
        code: 'CASE_NOT_FOUND',
      });
    }

    const contents = db.prepare('SELECT * FROM case_contents WHERE case_id = ?').all(caseRow.id);
    const result = openCasesForUser(req.user.id, caseRow, contents, count);
    for (const drop of result.newDrops) {
      broadcastLiveDrop(drop);
    }

    res.json({
      success: true,
      wonSkins: result.wonSkins,
      totalValue: result.totalValue,
      newBalance: result.newBalance,
      data: {
        wonSkins: result.wonSkins,
        totalValue: result.totalValue,
        newBalance: result.newBalance,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
