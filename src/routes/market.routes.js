import { Router } from 'express';
import { config } from '../config/env.js';
import { db, runInTransaction } from '../db/database.js';
import { optionalAuth, requireAuth } from '../middleware/auth.js';
import { generateId } from '../utils/cs2.js';
import { createNotification } from '../utils/notifications.js';
import { formatInventoryItem, formatMarketListing } from '../utils/formatters.js';

const router = Router();

function parseListParam(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  return String(val)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

router.get('/price-history/:skinId', (req, res) => {
  const { period = '30d' } = req.query;
  const conditions = ['skin_id = ?'];
  const params = [req.params.skinId];

  if (period === '7d' || period === '30d') {
    const days = period === '7d' ? 7 : 30;
    const since = new Date(Date.now() - days * 86400000).toISOString();
    conditions.push('recorded_at >= ?');
    params.push(since);
  }

  const rows = db
    .prepare(
      `SELECT price, recorded_at AS date FROM price_history WHERE ${conditions.join(' AND ')} ORDER BY recorded_at ASC`
    )
    .all(...params);

  const prices = rows.map((r) => r.price);
  const stats =
    prices.length > 0
      ? {
          avg: Math.round(prices.reduce((a, b) => a + b, 0) / prices.length),
          min: Math.min(...prices),
          max: Math.max(...prices),
        }
      : { avg: 0, min: 0, max: 0 };

  res.json({
    success: true,
    data: {
      history: rows,
      stats,
    },
  });
});

router.get('/', optionalAuth, (req, res) => {
  const { search, category, weapon, rarity, condition, minPrice, maxPrice, statTrak, sort, myListings } =
    req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const perPage = Math.min(100, Math.max(1, Number(req.query.perPage) || 20));

  const conditions = ["ml.status = 'active'"];
  const params = [];

  if (myListings === 'true' && req.user) {
    conditions.pop(); // allow seeing both active & sold in "Мои лоты"
    conditions.push('ml.seller_id = ?');
    params.push(req.user.id);
  }

  if (search) {
    conditions.push('LOWER(ml.skin_name) LIKE ?');
    params.push(`%${String(search).trim().toLowerCase()}%`);
  }

  const categories = parseListParam(category);
  if (categories.length > 0) {
    conditions.push(`ml.category IN (${categories.map(() => '?').join(', ')})`);
    params.push(...categories);
  }

  if (weapon && weapon !== 'all') {
    conditions.push('ml.weapon = ?');
    params.push(String(weapon));
  }

  const rarities = parseListParam(rarity);
  if (rarities.length > 0) {
    conditions.push(`ml.rarity IN (${rarities.map(() => '?').join(', ')})`);
    params.push(...rarities);
  }

  const conds = parseListParam(condition);
  if (conds.length > 0) {
    conditions.push(`ml.condition IN (${conds.map(() => '?').join(', ')})`);
    params.push(...conds);
  }

  if (minPrice !== undefined && minPrice !== '') {
    conditions.push('ml.price >= ?');
    params.push(Number(minPrice));
  }

  if (maxPrice !== undefined && maxPrice !== '') {
    conditions.push('ml.price <= ?');
    params.push(Number(maxPrice));
  }

  if (statTrak === 'true' || statTrak === '1') {
    conditions.push('ml.stat_trak = 1');
  } else if (statTrak === 'false' || statTrak === '0') {
    conditions.push('ml.stat_trak = 0');
  }

  let orderBy = 'ml.listed_at DESC';
  switch (sort) {
    case 'price_asc':
      orderBy = 'ml.price ASC';
      break;
    case 'price_desc':
      orderBy = 'ml.price DESC';
      break;
    case 'float_asc':
      orderBy = 'ml.float_val ASC';
      break;
    case 'popular':
      orderBy = 'ml.views DESC';
      break;
    case 'date_desc':
    default:
      orderBy = 'ml.listed_at DESC';
      break;
  }

  const whereClause = conditions.join(' AND ');
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM market_listings ml WHERE ${whereClause}`)
    .get(...params);

  const offset = (page - 1) * perPage;
  const rows = db
    .prepare(
      `SELECT ml.*, u.username AS seller_username, u.avatar AS seller_avatar
       FROM market_listings ml
       JOIN users u ON ml.seller_id = u.id
       WHERE ${whereClause}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`
    )
    .all(...params, perPage, offset);

  res.json({
    success: true,
    data: rows.map(formatMarketListing),
    pagination: {
      page,
      perPage,
      total: totalRow.total,
      totalPages: Math.max(1, Math.ceil(totalRow.total / perPage)),
    },
  });
});

router.get('/:id', (req, res) => {
  const row = db
    .prepare(
      `SELECT ml.*, u.username AS seller_username, u.avatar AS seller_avatar
       FROM market_listings ml
       JOIN users u ON ml.seller_id = u.id
       WHERE ml.id = ?`
    )
    .get(req.params.id);

  if (!row) {
    return res.status(404).json({
      success: false,
      message: 'Лот не найден',
      code: 'LISTING_NOT_FOUND',
    });
  }

  db.prepare('UPDATE market_listings SET views = views + 1 WHERE id = ?').run(row.id);
  row.views += 1;

  res.json({
    success: true,
    data: formatMarketListing(row),
  });
});

router.post('/sell', requireAuth, (req, res, next) => {
  try {
    const { inventoryItemId } = req.body || {};
    const price = Number(req.body?.price);

    if (!inventoryItemId) {
      return res.status(400).json({
        success: false,
        message: 'Укажите ID предмета из инвентаря',
        code: 'VALIDATION_ERROR',
      });
    }

    if (!Number.isFinite(price) || price <= 0 || !Number.isInteger(price)) {
      return res.status(400).json({
        success: false,
        message: 'Укажите корректную целую цену',
        code: 'INVALID_PRICE',
      });
    }

    const listing = runInTransaction(() => {
      const item = db
        .prepare('SELECT * FROM inventory_items WHERE id = ? AND user_id = ?')
        .get(inventoryItemId, req.user.id);

      if (!item) {
        const err = new Error('Предмет не найден в вашем инвентаре');
        err.statusCode = 404;
        err.code = 'ITEM_NOT_FOUND';
        throw err;
      }

      if (item.is_listed) {
        const err = new Error('Этот предмет уже выставлен на продажу');
        err.statusCode = 400;
        err.code = 'ALREADY_LISTED';
        throw err;
      }

      const listingId = generateId('listing');
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO market_listings (
          id, seller_id, inventory_item_id, skin_id, skin_name, weapon, category, image, rarity,
          condition, condition_full, float_val, stat_trak, pattern, price, status, listed_at, views
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, 0)
      `).run(
        listingId,
        req.user.id,
        item.id,
        item.skin_id,
        item.skin_name,
        item.weapon,
        item.category,
        item.image,
        item.rarity,
        item.condition,
        item.condition_full,
        item.float_val,
        item.stat_trak,
        item.pattern,
        price,
        now
      );

      db.prepare('UPDATE inventory_items SET is_listed = 1, listing_id = ? WHERE id = ?').run(
        listingId,
        item.id
      );

      const created = db
        .prepare(
          `SELECT ml.*, u.username AS seller_username, u.avatar AS seller_avatar
           FROM market_listings ml
           JOIN users u ON ml.seller_id = u.id
           WHERE ml.id = ?`
        )
        .get(listingId);

      return formatMarketListing(created);
    });

    res.status(201).json({
      success: true,
      data: listing,
      message: 'Скин выставлен на продажу',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/buy/:id', requireAuth, (req, res, next) => {
  try {
    const result = runInTransaction(() => {
      const listing = db
        .prepare('SELECT * FROM market_listings WHERE id = ?')
        .get(req.params.id);

      if (!listing || listing.status !== 'active') {
        const err = new Error('Скин уже продан или снят с продажи');
        err.statusCode = 404;
        err.code = 'LISTING_UNAVAILABLE';
        throw err;
      }

      if (listing.seller_id === req.user.id) {
        const err = new Error('Нельзя купить собственный лот');
        err.statusCode = 400;
        err.code = 'SELF_PURCHASE';
        throw err;
      }

      const buyer = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      if (buyer.balance < listing.price) {
        const missing = listing.price - buyer.balance;
        const err = new Error(`Недостаточно средств. Пополните баланс на ${missing} монет`);
        err.statusCode = 400;
        err.code = 'INSUFFICIENT_BALANCE';
        throw err;
      }

      const seller = db.prepare('SELECT * FROM users WHERE id = ?').get(listing.seller_id);
      const commission = Math.round(listing.price * config.marketCommissionRate);
      const sellerProceeds = listing.price - commission;
      const now = new Date().toISOString();

      const newBuyerBalance = buyer.balance - listing.price;
      const newSellerBalance = seller.balance + sellerProceeds;

      db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBuyerBalance, buyer.id);
      db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newSellerBalance, seller.id);
      db.prepare("UPDATE market_listings SET status = 'sold', sold_at = ? WHERE id = ?").run(
        now,
        listing.id
      );

      let newInvId;
      if (listing.inventory_item_id) {
        db.prepare(`
          UPDATE inventory_items
          SET user_id = ?, is_listed = 0, listing_id = NULL, obtained_at = ?, source = 'Маркетплейс', price = ?
          WHERE id = ?
        `).run(buyer.id, now, listing.price, listing.inventory_item_id);
        newInvId = listing.inventory_item_id;
      } else {
        newInvId = generateId('inv');
        db.prepare(`
          INSERT INTO inventory_items (
            id, user_id, skin_id, skin_name, weapon, category, image, rarity, collection,
            condition, condition_full, float_val, pattern, stat_trak, price, obtained_at, source, is_listed, listing_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Market Collection', ?, ?, ?, ?, ?, ?, ?, 'Маркетплейс', 0, NULL)
        `).run(
          newInvId,
          buyer.id,
          listing.skin_id,
          listing.skin_name,
          listing.weapon,
          listing.category,
          listing.image,
          listing.rarity,
          listing.condition,
          listing.condition_full,
          listing.float_val,
          listing.pattern,
          listing.stat_trak,
          listing.price,
          now
        );
      }

      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'market_buy', ?, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        buyer.id,
        -listing.price,
        newBuyerBalance,
        `Покупка ${listing.skin_name}`,
        JSON.stringify({ listingId: listing.id, skinName: listing.skin_name, sellerId: seller.id }),
        now
      );

      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'market_sell', ?, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        seller.id,
        sellerProceeds,
        newSellerBalance,
        `Продажа ${listing.skin_name}`,
        JSON.stringify({
          listingId: listing.id,
          skinName: listing.skin_name,
          buyerId: buyer.id,
          commission,
        }),
        now
      );

      createNotification(seller.id, {
        type: 'market_sell',
        title: 'Скин продан на маркете',
        message: `Ваш скин ${listing.skin_name} продан! Начислено ${sellerProceeds} монет.`,
      });

      db.prepare('INSERT INTO price_history (skin_id, price, recorded_at) VALUES (?, ?, ?)').run(
        listing.skin_id,
        listing.price,
        now
      );

      const purchasedItem = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(newInvId);
      return {
        item: formatInventoryItem(purchasedItem),
        newBalance: newBuyerBalance,
      };
    });

    res.json({
      success: true,
      newBalance: result.newBalance,
      data: result,
      message: 'Скин успешно куплен!',
    });
  } catch (err) {
    next(err);
  }
});

router.delete('/:id', requireAuth, (req, res, next) => {
  try {
    runInTransaction(() => {
      const listing = db
        .prepare('SELECT * FROM market_listings WHERE id = ?')
        .get(req.params.id);

      if (!listing) {
        const err = new Error('Лот не найден');
        err.statusCode = 404;
        err.code = 'LISTING_NOT_FOUND';
        throw err;
      }

      if (listing.seller_id !== req.user.id) {
        const err = new Error('Вы не можете снять чужой лот');
        err.statusCode = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }

      if (listing.status !== 'active') {
        const err = new Error('Лот уже продан или снят');
        err.statusCode = 400;
        err.code = 'LISTING_NOT_ACTIVE';
        throw err;
      }

      db.prepare("UPDATE market_listings SET status = 'cancelled' WHERE id = ?").run(listing.id);

      if (listing.inventory_item_id) {
        db.prepare('UPDATE inventory_items SET is_listed = 0, listing_id = NULL WHERE id = ?').run(
          listing.inventory_item_id
        );
      }

      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'market_cancel', 0, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        req.user.id,
        req.user.balance,
        `Снятие с продажи: ${listing.skin_name}`,
        JSON.stringify({ listingId: listing.id, skinName: listing.skin_name }),
        new Date().toISOString()
      );
    });

    res.json({
      success: true,
      message: 'Лот снят с продажи',
    });
  } catch (err) {
    next(err);
  }
});

export default router;
