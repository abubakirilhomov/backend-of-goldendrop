import { db } from '../db/database.js';
import { generateId } from './cs2.js';

export function createNotification(userId, { type, title, message }) {
  const id = generateId('ntf');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO notifications (id, user_id, type, title, message, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?)
  `).run(id, userId, type, title, message, now);
  return id;
}

export function formatNotification(row) {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    isRead: Boolean(row.is_read),
    createdAt: row.created_at,
  };
}
