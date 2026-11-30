import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from '../db/database.js';
import { config } from '../config/env.js';
import { generateId } from '../utils/cs2.js';
import { formatUser } from '../utils/formatters.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

const router = Router();
const DEFAULT_AVATAR = 'https://avatars.steamstatic.com/fef49e7fa7e1997310d705b2a6158ff8dc1cdfeb_full.jpg';

const authLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  message: 'Слишком много попыток авторизации. Подождите минуту.',
});

function signTokens(userId) {
  const token = jwt.sign({ userId }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
  const refreshToken = jwt.sign({ userId }, config.jwtRefreshSecret, {
    expiresIn: config.jwtRefreshExpiresIn,
  });
  return { token, refreshToken };
}

router.post('/register', authLimiter, (req, res) => {
  const { username, email, password } = req.body || {};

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
  const initialBalance = 1000;

  db.prepare(`
    INSERT INTO users (id, username, email, password_hash, avatar, balance, cases_opened, total_drop_value, best_drop_json, registered_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, 0, NULL, ?)
  `).run(id, normalizedUsername, normalizedEmail, passwordHash, DEFAULT_AVATAR, initialBalance, now);

  db.prepare(`
    INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
    VALUES (?, ?, 'deposit', ?, ?, ?, ?, ?)
  `).run(
    generateId('txn'),
    id,
    initialBalance,
    initialBalance,
    'Приветственный бонус при регистрации',
    JSON.stringify({ method: 'welcome_bonus' }),
    now
  );

  const createdUser = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  const { token, refreshToken } = signTokens(id);

  return res.status(201).json({
    success: true,
    user: formatUser(createdUser),
    token,
    refreshToken,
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
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Пользователь не найден',
        code: 'UNAUTHORIZED',
      });
    }
    const tokens = signTokens(user.id);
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

router.get('/me', requireAuth, (req, res) => {
  return res.json({
    success: true,
    user: formatUser(req.user),
  });
});

export default router;
