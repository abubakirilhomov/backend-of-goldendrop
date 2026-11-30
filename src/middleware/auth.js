import jwt from 'jsonwebtoken';
import { config } from '../config/env.js';
import { db } from '../db/database.js';

export function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      success: false,
      message: 'Требуется авторизация',
      code: 'UNAUTHORIZED',
    });
  }

  const token = authHeader.slice(7);
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Пользователь не найден',
        code: 'UNAUTHORIZED',
      });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({
      success: false,
      message: 'Недействительный или истекший токен',
      code: 'TOKEN_INVALID',
    });
  }
}

export function optionalAuth(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    try {
      const payload = jwt.verify(token, config.jwtSecret);
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.userId);
      if (user) {
        req.user = user;
      }
    } catch {
      // Ignore invalid token on optional auth routes
    }
  }
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: 'Доступ запрещён: требуются права администратора',
      code: 'FORBIDDEN',
    });
  }
  next();
}
