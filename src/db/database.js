import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../config/env.js';

const dbDir = path.dirname(path.resolve(config.dbPath));
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new DatabaseSync(path.resolve(config.dbPath));

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      avatar TEXT NOT NULL,
      balance INTEGER NOT NULL DEFAULT 1000,
      cases_opened INTEGER NOT NULL DEFAULT 0,
      total_drop_value INTEGER NOT NULL DEFAULT 0,
      best_drop_json TEXT,
      registered_at TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      referral_code TEXT,
      referred_by TEXT,
      server_seed TEXT,
      client_seed TEXT,
      nonce INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS cases (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      image TEXT NOT NULL,
      price INTEGER NOT NULL,
      category TEXT NOT NULL DEFAULT 'standard',
      is_new INTEGER NOT NULL DEFAULT 0,
      is_hot INTEGER NOT NULL DEFAULT 0,
      discount_json TEXT
    );

    CREATE TABLE IF NOT EXISTS case_contents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      case_id TEXT NOT NULL,
      skin_id TEXT NOT NULL,
      name TEXT NOT NULL,
      weapon TEXT NOT NULL,
      category TEXT NOT NULL,
      rarity TEXT NOT NULL,
      image TEXT NOT NULL,
      collection TEXT NOT NULL DEFAULT 'CS2 Collection',
      min_price INTEGER NOT NULL,
      max_price INTEGER NOT NULL,
      FOREIGN KEY (case_id) REFERENCES cases(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      skin_id TEXT NOT NULL,
      skin_name TEXT NOT NULL,
      weapon TEXT NOT NULL,
      category TEXT NOT NULL,
      image TEXT NOT NULL,
      rarity TEXT NOT NULL,
      collection TEXT NOT NULL,
      condition TEXT NOT NULL,
      condition_full TEXT NOT NULL,
      float_val REAL NOT NULL,
      pattern INTEGER NOT NULL,
      stat_trak INTEGER NOT NULL DEFAULT 0,
      price INTEGER NOT NULL,
      obtained_at TEXT NOT NULL,
      source TEXT NOT NULL,
      is_listed INTEGER NOT NULL DEFAULT 0,
      listing_id TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS market_listings (
      id TEXT PRIMARY KEY,
      seller_id TEXT NOT NULL,
      inventory_item_id TEXT,
      skin_id TEXT NOT NULL,
      skin_name TEXT NOT NULL,
      weapon TEXT NOT NULL,
      category TEXT NOT NULL,
      image TEXT NOT NULL,
      rarity TEXT NOT NULL,
      condition TEXT NOT NULL,
      condition_full TEXT NOT NULL,
      float_val REAL NOT NULL,
      stat_trak INTEGER NOT NULL DEFAULT 0,
      pattern INTEGER NOT NULL,
      price INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      listed_at TEXT NOT NULL,
      sold_at TEXT,
      views INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (seller_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      description TEXT NOT NULL,
      metadata_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS live_drops (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      avatar TEXT NOT NULL,
      skin_id TEXT NOT NULL,
      skin_name TEXT NOT NULL,
      skin_image TEXT NOT NULL,
      rarity TEXT NOT NULL,
      condition TEXT NOT NULL,
      case_name TEXT NOT NULL,
      price INTEGER NOT NULL,
      dropped_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      skin_id TEXT NOT NULL,
      price INTEGER NOT NULL,
      recorded_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promo_codes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      reward INTEGER NOT NULL,
      max_uses INTEGER NOT NULL DEFAULT 100,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS promo_redemptions (
      id TEXT PRIMARY KEY,
      promo_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      redeemed_at TEXT NOT NULL,
      UNIQUE(promo_id, user_id),
      FOREIGN KEY (promo_id) REFERENCES promo_codes(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS battles (
      id TEXT PRIMARY KEY,
      creator_id TEXT NOT NULL,
      mode TEXT NOT NULL,
      max_players INTEGER NOT NULL,
      case_ids_json TEXT NOT NULL,
      entry_cost INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      winner_id TEXT,
      total_pot INTEGER NOT NULL DEFAULT 0,
      rounds_json TEXT,
      created_at TEXT NOT NULL,
      started_at TEXT,
      finished_at TEXT,
      FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS battle_participants (
      id TEXT PRIMARY KEY,
      battle_id TEXT NOT NULL,
      user_id TEXT,
      is_bot INTEGER NOT NULL DEFAULT 0,
      username TEXT NOT NULL,
      avatar TEXT NOT NULL,
      slot INTEGER NOT NULL,
      total_value INTEGER NOT NULL DEFAULT 0,
      drops_json TEXT,
      joined_at TEXT NOT NULL,
      UNIQUE(battle_id, slot),
      FOREIGN KEY (battle_id) REFERENCES battles(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS refresh_tokens (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      reward INTEGER NOT NULL,
      target INTEGER NOT NULL DEFAULT 1,
      metric TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_achievements (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      achievement_id TEXT NOT NULL,
      claimed_at TEXT NOT NULL,
      UNIQUE(user_id, achievement_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (achievement_id) REFERENCES achievements(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_id TEXT,
      payload TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (admin_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_inventory_user ON inventory_items(user_id);
    CREATE INDEX IF NOT EXISTS idx_market_status ON market_listings(status);
    CREATE INDEX IF NOT EXISTS idx_market_seller ON market_listings(seller_id);
    CREATE INDEX IF NOT EXISTS idx_txn_user ON transactions(user_id);
    CREATE INDEX IF NOT EXISTS idx_price_history_skin ON price_history(skin_id);
    CREATE INDEX IF NOT EXISTS idx_promo_code ON promo_codes(code);
    CREATE INDEX IF NOT EXISTS idx_promo_redemptions_user ON promo_redemptions(user_id);
    CREATE INDEX IF NOT EXISTS idx_battles_status ON battles(status);
    CREATE INDEX IF NOT EXISTS idx_battle_participants_battle ON battle_participants(battle_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens(user_id);
    CREATE INDEX IF NOT EXISTS idx_admin_audit_action ON admin_audit_logs(action);
    CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at);
  `);

  // Safe migrations for existing databases
  const userCols = db.prepare('PRAGMA table_info(users)').all();
  if (!userCols.some((c) => c.name === 'last_daily_bonus_at')) {
    db.exec('ALTER TABLE users ADD COLUMN last_daily_bonus_at TEXT;');
  }
  if (!userCols.some((c) => c.name === 'role')) {
    db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user';");
  }
  if (!userCols.some((c) => c.name === 'referral_code')) {
    db.exec('ALTER TABLE users ADD COLUMN referral_code TEXT;');
  }
  if (!userCols.some((c) => c.name === 'referred_by')) {
    db.exec('ALTER TABLE users ADD COLUMN referred_by TEXT;');
  }
  if (!userCols.some((c) => c.name === 'server_seed')) {
    db.exec('ALTER TABLE users ADD COLUMN server_seed TEXT;');
  }
  if (!userCols.some((c) => c.name === 'client_seed')) {
    db.exec('ALTER TABLE users ADD COLUMN client_seed TEXT;');
  }
  if (!userCols.some((c) => c.name === 'nonce')) {
    db.exec('ALTER TABLE users ADD COLUMN nonce INTEGER NOT NULL DEFAULT 0;');
  }

  db.exec('CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code);');
}

export function runInTransaction(fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
