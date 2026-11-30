import { Router } from 'express';
import { db, runInTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { generateId } from '../utils/cs2.js';
import { formatTransaction, formatUser } from '../utils/formatters.js';

const router = Router();
const DAILY_BONUS_AMOUNT = 100;
const DAILY_BONUS_COOLDOWN_MS = 24 * 60 * 60 * 1000;

const depositLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 15,
  message: 'Слишком много попыток пополнения. Подождите минуту.',
});

router.use(requireAuth);

router.get('/profile', (req, res) => {
  const user = formatUser(req.user);
  res.json({
    success: true,
    user,
    data: user,
  });
});

router.put('/profile', (req, res) => {
  const { username, avatar } = req.body || {};
  const updates = [];
  const params = [];

  if (username !== undefined) {
    const trimmed = String(username).trim();
    if (trimmed.length < 3 || trimmed.length > 20 || !/^[a-zA-Z0-9_]+$/.test(trimmed)) {
      return res.status(400).json({
        success: false,
        message: 'Имя пользователя: 3-20 символов (буквы, цифры, _)',
        code: 'VALIDATION_ERROR',
      });
    }
    const duplicate = db
      .prepare('SELECT id FROM users WHERE LOWER(username) = ? AND id != ?')
      .get(trimmed.toLowerCase(), req.user.id);
    if (duplicate) {
      return res.status(409).json({
        success: false,
        message: 'Это имя пользователя уже занято',
        code: 'USERNAME_TAKEN',
      });
    }
    updates.push('username = ?');
    params.push(trimmed);
  }

  if (avatar !== undefined && typeof avatar === 'string' && avatar.trim()) {
    updates.push('avatar = ?');
    params.push(avatar.trim());
  }

  if (updates.length > 0) {
    params.push(req.user.id);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  }

  const updated = formatUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id));
  res.json({
    success: true,
    user: updated,
    data: updated,
  });
});

router.get('/balance', (req, res) => {
  res.json({
    success: true,
    balance: req.user.balance,
    data: { balance: req.user.balance },
  });
});

router.post('/deposit', depositLimiter, (req, res) => {
  const amount = Number(req.body?.amount);
  const method = String(req.body?.method || 'card');

  if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(amount)) {
    return res.status(400).json({
      success: false,
      message: 'Укажите корректную целую сумму пополнения',
      code: 'INVALID_AMOUNT',
    });
  }

  if (amount > 1000000) {
    return res.status(400).json({
      success: false,
      message: 'Максимальная сумма одного пополнения — 1 000 000 монет',
      code: 'AMOUNT_TOO_LARGE',
    });
  }

  const result = runInTransaction(() => {
    const freshUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
    const newBalance = freshUser.balance + amount;
    const now = new Date().toISOString();

    db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, req.user.id);

    const txnId = generateId('txn');
    db.prepare(`
      INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
      VALUES (?, ?, 'deposit', ?, ?, ?, ?, ?)
    `).run(
      txnId,
      req.user.id,
      amount,
      newBalance,
      'Пополнение баланса',
      JSON.stringify({ method }),
      now
    );

    const txn = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txnId);
    return { balance: newBalance, transaction: formatTransaction(txn) };
  });

  res.json({
    success: true,
    balance: result.balance,
    data: result,
  });
});

router.get('/transactions', (req, res) => {
  const { type, period } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const perPage = Math.min(100, Math.max(1, Number(req.query.perPage) || 20));

  const conditions = ['user_id = ?'];
  const params = [req.user.id];

  if (type && type !== 'all') {
    conditions.push('type = ?');
    params.push(String(type));
  }

  if (period === '7d' || period === '30d') {
    const days = period === '7d' ? 7 : 30;
    const since = new Date(Date.now() - days * 86400000).toISOString();
    conditions.push('created_at >= ?');
    params.push(since);
  }

  const whereClause = conditions.join(' AND ');
  const totalRow = db
    .prepare(`SELECT COUNT(*) AS total FROM transactions WHERE ${whereClause}`)
    .get(...params);

  const offset = (page - 1) * perPage;
  const rows = db
    .prepare(
      `SELECT * FROM transactions WHERE ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`
    )
    .all(...params, perPage, offset);

  res.json({
    success: true,
    data: rows.map(formatTransaction),
    pagination: {
      page,
      perPage,
      total: totalRow.total,
      totalPages: Math.max(1, Math.ceil(totalRow.total / perPage)),
    },
  });
});

router.post('/daily-bonus', (req, res, next) => {
  try {
    const result = runInTransaction(() => {
      const freshUser = db
        .prepare('SELECT balance, last_daily_bonus_at FROM users WHERE id = ?')
        .get(req.user.id);

      const nowMs = Date.now();
      if (freshUser.last_daily_bonus_at) {
        const lastClaimMs = Date.parse(freshUser.last_daily_bonus_at);
        const elapsedMs = nowMs - lastClaimMs;
        if (elapsedMs < DAILY_BONUS_COOLDOWN_MS) {
          const remainingMs = DAILY_BONUS_COOLDOWN_MS - elapsedMs;
          const nextAvailableAt = new Date(lastClaimMs + DAILY_BONUS_COOLDOWN_MS).toISOString();
          return {
            cooldown: true,
            remainingMs,
            nextAvailableAt,
          };
        }
      }

      const now = new Date(nowMs).toISOString();
      const nextAvailableAt = new Date(nowMs + DAILY_BONUS_COOLDOWN_MS).toISOString();
      const newBalance = freshUser.balance + DAILY_BONUS_AMOUNT;

      db.prepare('UPDATE users SET balance = ?, last_daily_bonus_at = ? WHERE id = ?').run(
        newBalance,
        now,
        req.user.id
      );

      const txnId = generateId('txn');
      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'daily_bonus', ?, ?, ?, ?, ?)
      `).run(
        txnId,
        req.user.id,
        DAILY_BONUS_AMOUNT,
        newBalance,
        'Ежедневный бонус',
        JSON.stringify({ reward: DAILY_BONUS_AMOUNT }),
        now
      );

      return {
        cooldown: false,
        reward: DAILY_BONUS_AMOUNT,
        balance: newBalance,
        nextAvailableAt,
      };
    });

    if (result.cooldown) {
      return res.status(400).json({
        success: false,
        message: 'Ежедневный бонус уже получен. Возвращайтесь позже.',
        code: 'DAILY_BONUS_COOLDOWN',
        nextAvailableAt: result.nextAvailableAt,
        remainingMs: result.remainingMs,
      });
    }

    return res.json({
      success: true,
      reward: result.reward,
      balance: result.balance,
      nextAvailableAt: result.nextAvailableAt,
      data: {
        reward: result.reward,
        balance: result.balance,
        nextAvailableAt: result.nextAvailableAt,
      },
      message: `Получен ежедневный бонус: +${result.reward} монет!`,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
