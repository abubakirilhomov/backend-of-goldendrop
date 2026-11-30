import { Router } from 'express';
import { db, runInTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { generateId } from '../utils/cs2.js';
import { formatTransaction } from '../utils/formatters.js';
import { createNotification } from '../utils/notifications.js';

const router = Router();

router.post('/redeem', requireAuth, (req, res, next) => {
  try {
    const rawCode = req.body?.code;
    if (!rawCode || typeof rawCode !== 'string' || !rawCode.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Введите промокод',
        code: 'VALIDATION_ERROR',
      });
    }

    const normalizedCode = rawCode.trim().toUpperCase();

    const result = runInTransaction(() => {
      const promo = db
        .prepare('SELECT * FROM promo_codes WHERE UPPER(code) = ?')
        .get(normalizedCode);

      if (!promo || !promo.is_active) {
        const err = new Error('Промокод не найден или неактивен');
        err.statusCode = 404;
        err.code = 'PROMO_NOT_FOUND';
        throw err;
      }

      const nowMs = Date.now();
      if (promo.expires_at && Date.parse(promo.expires_at) <= nowMs) {
        const err = new Error('Срок действия промокода истёк');
        err.statusCode = 400;
        err.code = 'PROMO_EXPIRED';
        throw err;
      }

      if (promo.used_count >= promo.max_uses) {
        const err = new Error('Лимит активаций промокода исчерпан');
        err.statusCode = 400;
        err.code = 'PROMO_LIMIT_REACHED';
        throw err;
      }

      const alreadyRedeemed = db
        .prepare('SELECT id FROM promo_redemptions WHERE promo_id = ? AND user_id = ?')
        .get(promo.id, req.user.id);

      if (alreadyRedeemed) {
        const err = new Error('Вы уже активировали этот промокод');
        err.statusCode = 409;
        err.code = 'PROMO_ALREADY_REDEEMED';
        throw err;
      }

      const freshUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(req.user.id);
      const newBalance = freshUser.balance + promo.reward;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO promo_redemptions (id, promo_id, user_id, redeemed_at)
        VALUES (?, ?, ?, ?)
      `).run(generateId('pr'), promo.id, req.user.id, now);

      db.prepare('UPDATE promo_codes SET used_count = used_count + 1 WHERE id = ?').run(promo.id);
      db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, req.user.id);

      const txnId = generateId('txn');
      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'promo_redeem', ?, ?, ?, ?, ?)
      `).run(
        txnId,
        req.user.id,
        promo.reward,
        newBalance,
        `Промокод: ${promo.code}`,
        JSON.stringify({ promoId: promo.id, code: promo.code, reward: promo.reward }),
        now
      );

      const txn = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txnId);
      createNotification(req.user.id, {
        type: 'promo_redeem',
        title: 'Промокод активирован',
        message: `Промокод ${promo.code} активирован! Начислено ${promo.reward} монет.`,
      });
      return {
        code: promo.code,
        reward: promo.reward,
        balance: newBalance,
        transaction: formatTransaction(txn),
      };
    });

    return res.json({
      success: true,
      reward: result.reward,
      balance: result.balance,
      data: result,
      message: `Промокод ${result.code} активирован! Начислено ${result.reward} монет`,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
