import { Router } from 'express';
import { db, runInTransaction } from '../db/database.js';
import { requireAuth, requireAdmin } from '../middleware/auth.js';
import { generateId, inferCategory } from '../utils/cs2.js';
import { formatCase, formatUser } from '../utils/formatters.js';

const router = Router();

router.use(requireAuth, requireAdmin);

function logAdminAction(adminId, action, targetId = null, payload = {}) {
  db.prepare(`
    INSERT INTO admin_audit_logs (id, admin_id, action, target_id, payload, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    generateId('audit'),
    adminId,
    action,
    targetId ? String(targetId) : null,
    JSON.stringify(payload ?? {}),
    new Date().toISOString()
  );
}

// ==================== CASES CRUD ====================

// GET /api/admin/cases
router.get('/cases', (_req, res) => {
  const cases = db.prepare('SELECT * FROM cases ORDER BY price ASC').all();
  const formatted = cases.map((c) => {
    const contents = db.prepare('SELECT * FROM case_contents WHERE case_id = ?').all(c.id);
    return formatCase(c, contents);
  });
  res.json({ success: true, cases: formatted });
});

// POST /api/admin/cases
router.post('/cases', (req, res) => {
  const { id, name, image, price, category = 'standard', isNew = false, isHot = false, discount = null, contents = [] } =
    req.body || {};

  if (!name || !Number.isFinite(Number(price)) || Number(price) <= 0) {
    return res.status(400).json({
      success: false,
      message: 'Укажите название кейса и корректную цену (> 0)',
      code: 'VALIDATION_ERROR',
    });
  }

  const caseId = id ? String(id).trim() : generateId('case');
  const existing = db.prepare('SELECT id FROM cases WHERE id = ?').get(caseId);
  if (existing) {
    return res.status(409).json({
      success: false,
      message: 'Кейс с таким ID уже существует',
      code: 'CASE_EXISTS',
    });
  }

  const created = runInTransaction(() => {
    db.prepare(`
      INSERT INTO cases (id, name, image, price, category, is_new, is_hot, discount_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      caseId,
      String(name).trim(),
      image || 'https://community.fastly.steamstatic.com/economy/image/-9a81dlWLwJ2UUGcVs_nsVtzdOEdtWwKGZZLQHTxDZ7I56KU0Zwwo4NUX4oFJZEHLbXU5A1PIYQNqhpOSV-fRPasw8rsUFJ5KBFZv668FFUxnaabJWxG7Irhw9bYxq6jNe_Uw2lQ7ZEni7iXpN6hjgK2-kNsZWGgItOLbEZgN1xI_yM',
      Math.round(Number(price)),
      String(category),
      isNew ? 1 : 0,
      isHot ? 1 : 0,
      discount ? JSON.stringify(discount) : null
    );

    if (Array.isArray(contents) && contents.length > 0) {
      const insertContent = db.prepare(`
        INSERT INTO case_contents (case_id, skin_id, name, weapon, category, rarity, image, collection, min_price, max_price)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const item of contents) {
        insertContent.run(
          caseId,
          item.skinId || generateId('skin'),
          item.name,
          item.weapon || 'AK-47',
          item.category || inferCategory(item.weapon || 'AK-47'),
          (item.rarity || 'MILSPEC').toUpperCase(),
          item.image || '',
          item.collection || 'CS2 Collection',
          Math.round(Number(item.minPrice || 100)),
          Math.round(Number(item.maxPrice || item.minPrice || 150))
        );
      }
    }

    const row = db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
    const caseContents = db.prepare('SELECT * FROM case_contents WHERE case_id = ?').all(caseId);
    return formatCase(row, caseContents);
  });

  logAdminAction(req.user.id, 'case_create', created.id, {
    name: created.name,
    price: created.price,
    category: created.category,
  });

  res.status(201).json({ success: true, case: created });
});

// PATCH /api/admin/cases/:id
router.patch('/cases/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM cases WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({
      success: false,
      message: 'Кейс не найден',
      code: 'CASE_NOT_FOUND',
    });
  }

  const { name, image, price, category, isNew, isHot, discount } = req.body || {};
  const nextPrice = price !== undefined ? Math.round(Number(price)) : existing.price;
  if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
    return res.status(400).json({
      success: false,
      message: 'Некорректная цена кейса',
      code: 'VALIDATION_ERROR',
    });
  }

  db.prepare(`
    UPDATE cases
    SET name = ?, image = ?, price = ?, category = ?, is_new = ?, is_hot = ?, discount_json = ?
    WHERE id = ?
  `).run(
    name !== undefined ? String(name).trim() : existing.name,
    image !== undefined ? String(image) : existing.image,
    nextPrice,
    category !== undefined ? String(category) : existing.category,
    isNew !== undefined ? (isNew ? 1 : 0) : existing.is_new,
    isHot !== undefined ? (isHot ? 1 : 0) : existing.is_hot,
    discount !== undefined ? (discount ? JSON.stringify(discount) : null) : existing.discount_json,
    existing.id
  );

  const updated = db.prepare('SELECT * FROM cases WHERE id = ?').get(existing.id);
  const contents = db.prepare('SELECT * FROM case_contents WHERE case_id = ?').all(existing.id);
  logAdminAction(req.user.id, 'case_update', existing.id, req.body || {});
  res.json({ success: true, case: formatCase(updated, contents) });
});

// DELETE /api/admin/cases/:id
router.delete('/cases/:id', (req, res) => {
  const existing = db.prepare('SELECT id FROM cases WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({
      success: false,
      message: 'Кейс не найден',
      code: 'CASE_NOT_FOUND',
    });
  }

  db.prepare('DELETE FROM cases WHERE id = ?').run(existing.id);
  logAdminAction(req.user.id, 'case_delete', existing.id, {});
  res.json({ success: true, deletedId: existing.id });
});

// ==================== PROMO CODES CRUD ====================

function formatPromo(row) {
  return {
    id: row.id,
    code: row.code,
    reward: row.reward,
    maxUses: row.max_uses,
    usedCount: row.used_count,
    expiresAt: row.expires_at,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

// GET /api/admin/promo
router.get('/promo', (_req, res) => {
  const rows = db.prepare('SELECT * FROM promo_codes ORDER BY created_at DESC').all();
  res.json({ success: true, promos: rows.map(formatPromo) });
});

// POST /api/admin/promo
router.post('/promo', (req, res) => {
  const { code, reward, maxUses = 100, expiresAt = null, isActive = true } = req.body || {};

  if (!code || !String(code).trim()) {
    return res.status(400).json({
      success: false,
      message: 'Укажите код промокода',
      code: 'VALIDATION_ERROR',
    });
  }

  const normalizedCode = String(code).trim().toUpperCase();
  const numericReward = Math.round(Number(reward));
  if (!Number.isFinite(numericReward) || numericReward <= 0) {
    return res.status(400).json({
      success: false,
      message: 'Награда должна быть больше 0',
      code: 'VALIDATION_ERROR',
    });
  }

  const existing = db.prepare('SELECT id FROM promo_codes WHERE code = ?').get(normalizedCode);
  if (existing) {
    return res.status(409).json({
      success: false,
      message: 'Такой промокод уже существует',
      code: 'PROMO_EXISTS',
    });
  }

  const promoId = generateId('promo');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO promo_codes (id, code, reward, max_uses, used_count, expires_at, is_active, created_at)
    VALUES (?, ?, ?, ?, 0, ?, ?, ?)
  `).run(
    promoId,
    normalizedCode,
    numericReward,
    Math.max(1, Math.round(Number(maxUses) || 100)),
    expiresAt ? String(expiresAt) : null,
    isActive ? 1 : 0,
    now
  );

  const created = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(promoId);
  logAdminAction(req.user.id, 'promo_create', promoId, {
    code: normalizedCode,
    reward: numericReward,
    maxUses: created.max_uses,
  });
  res.status(201).json({ success: true, promo: formatPromo(created) });
});

// PATCH /api/admin/promo/:id
router.patch('/promo/:id', (req, res) => {
  const existing = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({
      success: false,
      message: 'Промокод не найден',
      code: 'PROMO_NOT_FOUND',
    });
  }

  const { reward, maxUses, expiresAt, isActive } = req.body || {};
  const nextReward = reward !== undefined ? Math.round(Number(reward)) : existing.reward;
  if (!Number.isFinite(nextReward) || nextReward <= 0) {
    return res.status(400).json({
      success: false,
      message: 'Награда должна быть больше 0',
      code: 'VALIDATION_ERROR',
    });
  }

  db.prepare(`
    UPDATE promo_codes
    SET reward = ?, max_uses = ?, expires_at = ?, is_active = ?
    WHERE id = ?
  `).run(
    nextReward,
    maxUses !== undefined ? Math.max(1, Math.round(Number(maxUses))) : existing.max_uses,
    expiresAt !== undefined ? (expiresAt ? String(expiresAt) : null) : existing.expires_at,
    isActive !== undefined ? (isActive ? 1 : 0) : existing.is_active,
    existing.id
  );

  const updated = db.prepare('SELECT * FROM promo_codes WHERE id = ?').get(existing.id);
  logAdminAction(req.user.id, 'promo_update', existing.id, req.body || {});
  res.json({ success: true, promo: formatPromo(updated) });
});

// DELETE /api/admin/promo/:id
router.delete('/promo/:id', (req, res) => {
  const existing = db.prepare('SELECT id FROM promo_codes WHERE id = ?').get(req.params.id);
  if (!existing) {
    return res.status(404).json({
      success: false,
      message: 'Промокод не найден',
      code: 'PROMO_NOT_FOUND',
    });
  }

  db.prepare('DELETE FROM promo_codes WHERE id = ?').run(existing.id);
  logAdminAction(req.user.id, 'promo_delete', existing.id, {});
  res.json({ success: true, deletedId: existing.id });
});

// ==================== USER BALANCE ADJUSTMENT ====================

// POST /api/admin/users/:id/balance
router.post('/users/:id/balance', (req, res) => {
  const { amount, mode = 'add', reason = 'Корректировка баланса администратором' } = req.body || {};
  const numericAmount = Math.round(Number(amount));

  if (!Number.isFinite(numericAmount)) {
    return res.status(400).json({
      success: false,
      message: 'Укажите корректную сумму (amount)',
      code: 'VALIDATION_ERROR',
    });
  }

  if (!['add', 'set'].includes(mode)) {
    return res.status(400).json({
      success: false,
      message: 'Допустимые режимы mode: add, set',
      code: 'VALIDATION_ERROR',
    });
  }

  try {
    const updatedUser = runInTransaction(() => {
      const targetUser = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
      if (!targetUser) {
        const err = new Error('Пользователь не найден');
        err.statusCode = 404;
        err.code = 'USER_NOT_FOUND';
        throw err;
      }

      const nextBalance =
        mode === 'set' ? Math.max(0, numericAmount) : Math.max(0, targetUser.balance + numericAmount);
      const delta = nextBalance - targetUser.balance;
      const now = new Date().toISOString();

      db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(nextBalance, targetUser.id);

      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'admin_adjustment', ?, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        targetUser.id,
        delta,
        nextBalance,
        String(reason),
        JSON.stringify({ adminId: req.user.id, mode, inputAmount: numericAmount }),
        now
      );

      return db.prepare('SELECT * FROM users WHERE id = ?').get(targetUser.id);
    });

    logAdminAction(req.user.id, 'balance_adjust', updatedUser.id, {
      mode,
      amount: numericAmount,
      balanceAfter: updatedUser.balance,
      reason: String(reason),
    });

    res.json({ success: true, user: formatUser(updatedUser) });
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

// ==================== ADMIN AUDIT LOGS ====================

// GET /api/admin/audit-logs
router.get('/audit-logs', (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;
  const action = req.query.action ? String(req.query.action).trim() : null;

  const whereClause = action ? 'WHERE l.action = ?' : '';
  const params = action ? [action] : [];

  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM admin_audit_logs l ${whereClause}`)
    .get(...params);

  const rows = db
    .prepare(
      `SELECT l.*, u.username AS admin_username
       FROM admin_audit_logs l
       LEFT JOIN users u ON u.id = l.admin_id
       ${whereClause}
       ORDER BY l.created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  const logs = rows.map((row) => ({
    id: row.id,
    adminId: row.admin_id,
    adminUsername: row.admin_username || null,
    action: row.action,
    targetId: row.target_id || null,
    payload: row.payload ? JSON.parse(row.payload) : {},
    createdAt: row.created_at,
  }));

  res.json({
    success: true,
    logs,
    pagination: {
      page,
      limit,
      total: totalRow.total,
      totalPages: Math.max(1, Math.ceil(totalRow.total / limit)),
    },
  });
});

export default router;
