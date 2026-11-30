import { Router } from 'express';
import { db, runInTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { generateId, rollSkinAttributes } from '../utils/cs2.js';
import { formatInventoryItem } from '../utils/formatters.js';

const router = Router();
const HOUSE_EDGE = 0.95; // 5% house edge
const ALLOWED_MULTIPLIERS = [1.5, 2, 5, 10];

const upgradeLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  message: 'Слишком частые попытки апгрейда. Подождите немного.',
});

function getDistinctCatalogSkins() {
  const rows = db
    .prepare(`
      SELECT skin_id, name, weapon, category, rarity, image, collection,
             MIN(min_price) AS min_price, MAX(max_price) AS max_price
      FROM case_contents
      GROUP BY skin_id
    `)
    .all();

  return rows
    .map((r) => ({
      ...r,
      estimatedPrice: Math.round((r.min_price + r.max_price) / 2),
    }))
    .sort((a, b) => a.estimatedPrice - b.estimatedPrice);
}

// GET /api/upgrade/targets
router.get('/targets', (req, res) => {
  const { minPrice, maxPrice, basePrice, multiplier, rarity, search, limit = 50 } = req.query;

  let skins = getDistinctCatalogSkins();

  let effectiveMin = minPrice !== undefined ? Number(minPrice) : null;
  let effectiveMax = maxPrice !== undefined ? Number(maxPrice) : null;

  if (basePrice !== undefined && multiplier !== undefined) {
    const base = Number(basePrice);
    const mult = Number(multiplier);
    if (Number.isFinite(base) && base > 0 && Number.isFinite(mult) && mult > 1) {
      const targetCenter = base * mult;
      effectiveMin = effectiveMin ?? Math.round(targetCenter * 0.7);
      effectiveMax = effectiveMax ?? Math.round(targetCenter * 1.4);
    }
  }

  if (effectiveMin !== null && Number.isFinite(effectiveMin)) {
    skins = skins.filter((s) => s.estimatedPrice >= effectiveMin);
  }
  if (effectiveMax !== null && Number.isFinite(effectiveMax)) {
    skins = skins.filter((s) => s.estimatedPrice <= effectiveMax);
  }
  if (rarity) {
    const rarities = String(rarity).split(',').map((r) => r.trim().toUpperCase());
    skins = skins.filter((s) => rarities.includes(s.rarity));
  }
  if (search) {
    const q = String(search).toLowerCase();
    skins = skins.filter(
      (s) => s.name.toLowerCase().includes(q) || s.weapon.toLowerCase().includes(q)
    );
  }

  const maxLimit = Math.min(200, Math.max(1, Number(limit) || 50));
  const targets = skins.slice(0, maxLimit).map((s) => ({
    skinId: s.skin_id,
    name: s.name,
    weapon: s.weapon,
    category: s.category,
    rarity: s.rarity,
    image: s.image,
    collection: s.collection,
    minPrice: s.min_price,
    maxPrice: s.max_price,
    estimatedPrice: s.estimatedPrice,
  }));

  res.json({ success: true, targets });
});

// POST /api/upgrade
router.post('/', requireAuth, upgradeLimiter, (req, res) => {
  const { itemIds, targetSkinId, multiplier } = req.body || {};

  if (!Array.isArray(itemIds) || itemIds.length === 0) {
    return res.status(400).json({
      success: false,
      message: 'Выберите хотя бы один скин из инвентаря',
      code: 'INVALID_ITEMS',
    });
  }

  const uniqueIds = [...new Set(itemIds.map(String))];
  if (uniqueIds.length !== itemIds.length) {
    return res.status(400).json({
      success: false,
      message: 'Переданы дублирующиеся ID предметов',
      code: 'DUPLICATE_ITEMS',
    });
  }

  if (!targetSkinId && multiplier === undefined) {
    return res.status(400).json({
      success: false,
      message: 'Укажите targetSkinId или multiplier (1.5, 2, 5, 10)',
      code: 'MISSING_TARGET',
    });
  }

  if (!targetSkinId && !ALLOWED_MULTIPLIERS.includes(Number(multiplier))) {
    return res.status(400).json({
      success: false,
      message: `Допустимые множители: ${ALLOWED_MULTIPLIERS.join(', ')}`,
      code: 'INVALID_MULTIPLIER',
    });
  }

  try {
    const result = runInTransaction(() => {
      const placeholders = uniqueIds.map(() => '?').join(',');
      const stakedItems = db
        .prepare(`SELECT * FROM inventory_items WHERE id IN (${placeholders}) AND user_id = ?`)
        .all(...uniqueIds, req.user.id);

      if (stakedItems.length !== uniqueIds.length) {
        const err = new Error('Один или несколько предметов не найдены в вашем инвентаре');
        err.statusCode = 404;
        err.code = 'ITEM_NOT_FOUND';
        throw err;
      }

      if (stakedItems.some((item) => item.is_listed)) {
        const err = new Error('Нельзя использовать предметы, выставленные на продажу');
        err.statusCode = 400;
        err.code = 'ITEM_LISTED';
        throw err;
      }

      const inputTotalValue = stakedItems.reduce((sum, item) => sum + item.price, 0);
      if (inputTotalValue <= 0) {
        const err = new Error('Суммарная стоимость предметов должна быть больше 0');
        err.statusCode = 400;
        err.code = 'INVALID_ITEMS';
        throw err;
      }

      const catalog = getDistinctCatalogSkins();
      if (catalog.length === 0) {
        const err = new Error('Каталог скинов пуст');
        err.statusCode = 500;
        err.code = 'CATALOG_EMPTY';
        throw err;
      }

      let targetSkin;
      let targetPrice;

      if (targetSkinId) {
        targetSkin = catalog.find((s) => s.skin_id === targetSkinId);
        if (!targetSkin) {
          const err = new Error('Целевой скин не найден');
          err.statusCode = 404;
          err.code = 'TARGET_NOT_FOUND';
          throw err;
        }
        targetPrice = targetSkin.estimatedPrice;
        if (targetPrice <= inputTotalValue) {
          const err = new Error('Стоимость целевого скина должна быть выше суммарной стоимости выбранных предметов');
          err.statusCode = 400;
          err.code = 'INVALID_UPGRADE_TARGET';
          throw err;
        }
      } else {
        const mult = Number(multiplier);
        targetPrice = Math.round(inputTotalValue * mult);
        // Pick the skin whose estimatedPrice is closest to targetPrice
        targetSkin = catalog.reduce((best, cur) =>
          Math.abs(cur.estimatedPrice - targetPrice) < Math.abs(best.estimatedPrice - targetPrice)
            ? cur
            : best
        );
      }

      const rawChance = (inputTotalValue / targetPrice) * HOUSE_EDGE * 100;
      const chance = Number(Math.min(80, Math.max(1, rawChance)).toFixed(2));
      const roll = Number((Math.random() * 100).toFixed(2));
      const won = roll < chance;

      // Burn staked items
      db.prepare(`DELETE FROM inventory_items WHERE id IN (${placeholders}) AND user_id = ?`).run(
        ...uniqueIds,
        req.user.id
      );

      const user = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
      const now = new Date().toISOString();
      let wonItem = null;

      if (won) {
        const rolled = rollSkinAttributes(targetSkin);
        const invId = generateId('inv');
        const finalPrice = targetSkinId ? rolled.price : targetPrice;

        db.prepare(`
          INSERT INTO inventory_items (
            id, user_id, skin_id, skin_name, weapon, category, image, rarity, collection,
            condition, condition_full, float_val, pattern, stat_trak, price, obtained_at, source, is_listed, listing_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Upgrade', 0, NULL)
        `).run(
          invId,
          req.user.id,
          targetSkin.skin_id,
          targetSkin.name,
          targetSkin.weapon,
          targetSkin.category,
          targetSkin.image,
          targetSkin.rarity,
          targetSkin.collection,
          rolled.condition,
          rolled.conditionFull,
          rolled.float,
          rolled.pattern,
          rolled.statTrak ? 1 : 0,
          finalPrice,
          now
        );

        const createdRow = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(invId);
        wonItem = formatInventoryItem(createdRow);
      }

      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'upgrade', 0, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        req.user.id,
        user.balance,
        won
          ? `Апгрейд (победа ${chance}%): ${targetSkin.name}`
          : `Апгрейд (проигрыш ${chance}%): ${targetSkin.name}`,
        JSON.stringify({
          won,
          chance,
          roll,
          inputItemIds: uniqueIds,
          inputValue: inputTotalValue,
          targetSkinId: targetSkin.skin_id,
          targetPrice,
          wonItemId: wonItem ? wonItem.id : null,
        }),
        now
      );

      return {
        won,
        chance,
        roll,
        inputValue: inputTotalValue,
        targetPrice,
        item: wonItem,
      };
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
