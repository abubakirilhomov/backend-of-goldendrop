import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db, runInTransaction } from '../db/database.js';
import { config } from '../config/env.js';
import { generateId } from '../utils/cs2.js';
import { formatUser } from '../utils/formatters.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();
const DEFAULT_AVATAR = 'https://avatars.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb_full.jpg';
const REFERRAL_NEWCOMER_BONUS = 200;
const REFERRAL_OWNER_BONUS = 300;

const authLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  message: 'Слишком много попыток авторизации. Подождите минуту.',
});

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function signTokens(userId) {
  const token = jwt.sign({ userId }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
  const refreshToken = jwt.sign({ userId, jti: crypto.randomUUID() }, config.jwtRefreshSecret, {
    expiresIn: config.jwtRefreshExpiresIn,
  });

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 86400000).toISOString();
  db.prepare(`
    INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(generateId('rt'), userId, hashToken(refreshToken), expiresAt, now.toISOString());

  return { token, refreshToken };
}

router.post('/register', authLimiter, (req, res) => {
  const { username, email, password, referralCode } = req.body || {};

  if (!username || typeof username !== 'string' || username.trim().length < 3 || username.trim().length > 20) {
    return res.status(400).json({
      success: false,
      message: 'Имя пользователя должно содержать от 3 до 20 символов',
      code: 'VALIDATION_ERROR',
    });
  }

  if (!/^[a-zA-Z0-9_]+$/.test(username.trim())) {
    return res.status(400).json({
      success: false,
      message: 'Имя пользователя может содержать только буквы, цифры и _',
      code: 'VALIDATION_ERROR',
    });
  }

  if (!email || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return res.status(400).json({
      success: false,
      message: 'Укажите корректный email',
      code: 'VALIDATION_ERROR',
    });
  }

  if (!password || typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({
      success: false,
      message: 'Пароль должен содержать минимум 6 символов',
      code: 'VALIDATION_ERROR',
    });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const normalizedUsername = username.trim();

  const existing = db
    .prepare('SELECT id FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?')
    .get(normalizedEmail, normalizedUsername.toLowerCase());

  if (existing) {
    return res.status(409).json({
      success: false,
      message: 'Пользователь с таким email или именем уже существует',
      code: 'USER_EXISTS',
    });
  }

  const id = generateId('usr');
  const passwordHash = bcrypt.hashSync(password, 10);
  const now = new Date().toISOString();
  const baseWelcome = 1000;
  const ownReferralCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  const serverSeed = crypto.randomBytes(32).toString('hex');
  const clientSeed = crypto.randomBytes(8).toString('hex');

  const { createdUser, tokens } = runInTransaction(() => {
    let referrer = null;
    if (referralCode && typeof referralCode === 'string' && referralCode.trim()) {
      referrer = db
        .prepare('SELECT * FROM users WHERE UPPER(referral_code) = ?')
        .get(referralCode.trim().toUpperCase());
    }

    const newcomerBonus = referrer ? REFERRAL_NEWCOMER_BONUS : 0;
    const initialBalance = baseWelcome + newcomerBonus;

    db.prepare(`
      INSERT INTO users (
        id, username, email, password_hash, avatar, balance, cases_opened, total_drop_value,
        best_drop_json, registered_at, referral_code, referred_by, server_seed, client_seed, nonce
      ) VALUES (?, ?, ?, ?, ?, ?, 0, 0, NULL, ?, ?, ?, ?, ?, 0)
    `).run(
      id,
      normalizedUsername,
      normalizedEmail,
      passwordHash,
      DEFAULT_AVATAR,
      initialBalance,
      now,
      ownReferralCode,
      referrer ? referrer.id : null,
      serverSeed,
      clientSeed
    );

    db.prepare(`
      INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
      VALUES (?, ?, 'deposit', ?, ?, ?, ?, ?)
    `).run(
      generateId('txn'),
      id,
      baseWelcome,
      baseWelcome,
      'Приветственный бонус при регистрации',
      JSON.stringify({ method: 'welcome_bonus' }),
      now
    );

    if (referrer) {
      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'referral_bonus', ?, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        id,
        newcomerBonus,
        initialBalance,
        `Реферальный бонус по коду ${referrer.referral_code}`,
        JSON.stringify({ referrerId: referrer.id, referralCode: referrer.referral_code }),
        now
      );

      const nextReferrerBalance = referrer.balance + REFERRAL_OWNER_BONUS;
      db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(nextReferrerBalance, referrer.id);
      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'referral_bonus', ?, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        referrer.id,
        REFERRAL_OWNER_BONUS,
        nextReferrerBalance,
        `Бонус за приглашение ${normalizedUsername}`,
        JSON.stringify({ referredUserId: id, referredUsername: normalizedUsername }),
        now
      );
    }

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    const issued = signTokens(id);
    return { createdUser: userRow, tokens: issued };
  });

  return res.status(201).json({
    success: true,
    user: formatUser(createdUser),
    token: tokens.token,
    refreshToken: tokens.refreshToken,
  });
});

router.post('/login', authLimiter, (req, res) => {
  const { email, password } = req.body || {};

  if (!email || !password) {
    return res.status(400).json({
      success: false,
      message: 'Введите email и пароль',
      code: 'VALIDATION_ERROR',
    });
  }

  const user = db
    .prepare('SELECT * FROM users WHERE LOWER(email) = ?')
    .get(String(email).trim().toLowerCase());

  if (!user || !bcrypt.compareSync(String(password), user.password_hash)) {
    return res.status(401).json({
      success: false,
      message: 'Неверный email или пароль',
      code: 'INVALID_CREDENTIALS',
    });
  }

  const { token, refreshToken } = signTokens(user.id);

  return res.json({
    success: true,
    user: formatUser(user),
    token,
    refreshToken,
  });
});

router.post('/refresh', (req, res) => {
  const refreshToken = req.body?.refreshToken || req.headers.authorization?.replace('Bearer ', '');
  if (!refreshToken) {
    return res.status(401).json({
      success: false,
      message: 'Отсутствует токен обновления',
      code: 'UNAUTHORIZED',
    });
  }

  try {
    let payload;
    try {
      payload = jwt.verify(refreshToken, config.jwtRefreshSecret);
    } catch {
      payload = jwt.verify(refreshToken, config.jwtSecret);
    }
    const tokenRecord = db
      .prepare('SELECT * FROM refresh_tokens WHERE token_hash = ?')
      .get(hashToken(refreshToken));

    if (!tokenRecord || tokenRecord.revoked_at) {
      return res.status(401).json({
        success: false,
        message: 'Токен обновления отозван или недействителен',
        code: 'TOKEN_REVOKED',
      });
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Пользователь не найден',
        code: 'UNAUTHORIZED',
      });
    }

    const tokens = runInTransaction(() => {
      db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        tokenRecord.id
      );
      return signTokens(user.id);
    });

    return res.json({
      success: true,
      user: formatUser(user),
      token: tokens.token,
      refreshToken: tokens.refreshToken,
    });
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Недействительный токен обновления',
      code: 'TOKEN_INVALID',
    });
  }
});

router.post('/logout', (req, res) => {
  const refreshToken = req.body?.refreshToken || req.headers.authorization?.replace('Bearer ', '');
  if (refreshToken) {
    db.prepare('UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL').run(
      new Date().toISOString(),
      hashToken(refreshToken)
    );
  }
  return res.json({
    success: true,
    message: 'Выход выполнен',
  });
});

router.get('/me', requireAuth, (req, res) => {
  return res.json({
    success: true,
    user: formatUser(req.user),
  });
});

export default router;
