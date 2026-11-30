import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDbPath = path.join(os.tmpdir(), `goldendrop-test-${Date.now()}-${Math.random().toString(36).slice(2)}.db`);
process.env.DB_PATH = tempDbPath;
process.env.NODE_ENV = 'test';

const { createApp } = await import('../src/server.js');
const { db } = await import('../src/db/database.js');
const { resetAllRateLimiters } = await import('../src/middleware/rateLimit.js');

let server;
let baseUrl;

async function apiRequest(endpoint, { method = 'GET', body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, headers: res.headers, data };
}

describe('GOLDEN-DROP Backend API', () => {
  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    try {
      db.close();
    } catch {
      // ignore if already closed
    }
    for (const suffix of ['', '-shm', '-wal']) {
      const file = `${tempDbPath}${suffix}`;
      if (fs.existsSync(file)) fs.unlinkSync(file);
    }
  });

  beforeEach(() => {
    resetAllRateLimiters();
  });

  it('Auth: register, duplicate rejection, login, invalid password, /me', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'TestUser1', email: 'test1@example.com', password: 'password123' },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.data.success, true);
    assert.equal(reg.data.user.balance, 1000);
    assert.ok(reg.data.token);

    const dup = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'TestUser1', email: 'test1@example.com', password: 'password123' },
    });
    assert.equal(dup.status, 409);
    assert.equal(dup.data.code, 'USER_EXISTS');

    const badLogin = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: 'test1@example.com', password: 'wrongpassword' },
    });
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.data.code, 'INVALID_CREDENTIALS');

    const login = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email: 'test1@example.com', password: 'password123' },
    });
    assert.equal(login.status, 200);
    assert.ok(login.data.token);

    const me = await apiRequest('/auth/me', { token: login.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.email, 'test1@example.com');
  });

  it('Cases & Quick Sell: open case and quick sell won item', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'CasePlayer', email: 'case@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    const openRes = await apiRequest('/cases/fracture-case/open', {
      method: 'POST',
      token,
    });
    assert.equal(openRes.status, 200);
    assert.equal(openRes.data.success, true);
    assert.equal(openRes.data.newBalance, 1000 - 299);
    const wonItem = openRes.data.wonSkin;
    assert.ok(wonItem.id);

    const sellRes = await apiRequest(`/inventory/${wonItem.id}/sell`, {
      method: 'POST',
      token,
    });
    assert.equal(sellRes.status, 200);
    assert.equal(sellRes.data.success, true);
    const expectedPayout = Math.max(1, Math.round(wonItem.price * 0.85));
    assert.equal(sellRes.data.soldPrice, expectedPayout);
    assert.equal(sellRes.data.newBalance, 701 + expectedPayout);

    const repeatSell = await apiRequest(`/inventory/${wonItem.id}/sell`, {
      method: 'POST',
      token,
    });
    assert.equal(repeatSell.status, 404);
    assert.equal(repeatSell.data.code, 'ITEM_NOT_FOUND');
  });

  it('Marketplace: sell item, cancel listing, and buy listing', async () => {
    const sellerReg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'SellerOne', email: 'seller@example.com', password: 'password123' },
    });
    const buyerReg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'BuyerOne', email: 'buyer@example.com', password: 'password123' },
    });

    const openRes = await apiRequest('/cases/fracture-case/open', {
      method: 'POST',
      token: sellerReg.data.token,
    });
    const itemId = openRes.data.wonSkin.id;

    // List and cancel
    const list1 = await apiRequest('/market/sell', {
      method: 'POST',
      token: sellerReg.data.token,
      body: { inventoryItemId: itemId, price: 500 },
    });
    assert.equal(list1.status, 201);
    const listingId1 = list1.data.data.id;

    // Quick sell while listed must fail
    const quickSellListed = await apiRequest(`/inventory/${itemId}/sell`, {
      method: 'POST',
      token: sellerReg.data.token,
    });
    assert.equal(quickSellListed.status, 400);
    assert.equal(quickSellListed.data.code, 'ALREADY_LISTED');

    const cancelRes = await apiRequest(`/market/${listingId1}`, {
      method: 'DELETE',
      token: sellerReg.data.token,
    });
    assert.equal(cancelRes.status, 200);

    // Re-list and buy
    const list2 = await apiRequest('/market/sell', {
      method: 'POST',
      token: sellerReg.data.token,
      body: { inventoryItemId: itemId, price: 400 },
    });
    assert.equal(list2.status, 201);

    const buyRes = await apiRequest(`/market/buy/${list2.data.data.id}`, {
      method: 'POST',
      token: buyerReg.data.token,
    });
    assert.equal(buyRes.status, 200);
    assert.equal(buyRes.data.newBalance, 1000 - 400);

    const sellerMe = await apiRequest('/auth/me', { token: sellerReg.data.token });
    // 1000 - 299 + (400 - 5% = 380) = 1081
    assert.equal(sellerMe.data.user.balance, 1081);
  });

  it('Wallet, Promo Codes, and Daily Bonus', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'BonusUser', email: 'bonus@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    const dep = await apiRequest('/user/deposit', {
      method: 'POST',
      token,
      body: { amount: 500, method: 'card' },
    });
    assert.equal(dep.status, 200);
    assert.equal(dep.data.balance, 1500);

    const promo = await apiRequest('/promo/redeem', {
      method: 'POST',
      token,
      body: { code: 'welcome500' },
    });
    assert.equal(promo.status, 200);
    assert.equal(promo.data.reward, 500);
    assert.equal(promo.data.balance, 2000);

    const promoDup = await apiRequest('/promo/redeem', {
      method: 'POST',
      token,
      body: { code: 'WELCOME500' },
    });
    assert.equal(promoDup.status, 409);
    assert.equal(promoDup.data.code, 'PROMO_ALREADY_REDEEMED');

    const daily = await apiRequest('/user/daily-bonus', {
      method: 'POST',
      token,
    });
    assert.equal(daily.status, 200);
    assert.equal(daily.data.reward, 100);
    assert.equal(daily.data.balance, 2100);

    const dailyCooldown = await apiRequest('/user/daily-bonus', {
      method: 'POST',
      token,
    });
    assert.equal(dailyCooldown.status, 400);
    assert.equal(dailyCooldown.data.code, 'DAILY_BONUS_COOLDOWN');
    assert.ok(dailyCooldown.data.nextAvailableAt);
  });

  it('Trade-Up Contract: 10 CONSUMER items -> 1 INDUSTRIAL item', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'Trader10', email: 'trader10@example.com', password: 'password123' },
    });
    const token = reg.data.token;
    const userId = reg.data.user.id;

    // Insert 10 CONSUMER items directly for deterministic trade-up test
    const itemIds = [];
    const insertInv = db.prepare(`
      INSERT INTO inventory_items (
        id, user_id, skin_id, skin_name, weapon, category, image, rarity, collection,
        condition, condition_full, float_val, pattern, stat_trak, price, obtained_at, source, is_listed, listing_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'CONSUMER', 'Test Collection', 'FT', 'Field-Tested', 0.2, 10, 0, 50, ?, 'Test', 0, NULL)
    `);
    for (let i = 0; i < 10; i++) {
      const id = `inv-tu-${i}`;
      itemIds.push(id);
      insertInv.run(id, userId, 'mac10-lapis-gator', 'MAC-10 | Lapis Gator', 'MAC-10', 'smg', '/images/skins/mac10-lapis-gator.png', new Date().toISOString());
    }

    // Wrong count should fail
    const badCount = await apiRequest('/inventory/trade-up', {
      method: 'POST',
      token,
      body: { inventoryItemIds: itemIds.slice(0, 5) },
    });
    assert.equal(badCount.status, 400);
    assert.equal(badCount.data.code, 'INVALID_TRADE_UP');

    // Valid 10 items
    const okTrade = await apiRequest('/inventory/trade-up', {
      method: 'POST',
      token,
      body: { inventoryItemIds: itemIds },
    });
    assert.equal(okTrade.status, 200);
    assert.equal(okTrade.data.wonSkin.skin.rarity, 'INDUSTRIAL');

    const invAfter = await apiRequest('/inventory', { token });
    assert.equal(invAfter.data.pagination.total, 1);
    assert.equal(invAfter.data.data[0].id, okTrade.data.wonSkin.id);
  });

  it('SSE Stream & Online Users count in /stats', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'SseUser', email: 'sse@example.com', password: 'password123' },
    });

    const controller = new AbortController();
    const sseRes = await fetch(`${baseUrl}/drops/stream`, { signal: controller.signal });
    assert.equal(sseRes.status, 200);

    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    const firstChunk = await reader.read();
    const firstText = decoder.decode(firstChunk.value);
    assert.match(firstText, /event: connected/);

    const statsRes = await apiRequest('/stats');
    assert.equal(statsRes.status, 200);
    assert.ok(statsRes.data.data.onlineUsers >= 1);

    // Open a case and verify live drop event arrives on SSE stream
    const openRes = await apiRequest('/cases/fracture-case/open', {
      method: 'POST',
      token: reg.data.token,
    });
    assert.equal(openRes.status, 200);

    const dropChunk = await reader.read();
    const dropText = decoder.decode(dropChunk.value);
    assert.match(dropText, /event: drop/);

    controller.abort();
  });

  it('Rate Limiting on /api/user/deposit returns 429 after limit', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'RateUser', email: 'rate@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    for (let i = 0; i < 15; i++) {
      const ok = await apiRequest('/user/deposit', {
        method: 'POST',
        token,
        body: { amount: 10, method: 'card' },
      });
      assert.equal(ok.status, 200);
    }

    const limited = await apiRequest('/user/deposit', {
      method: 'POST',
      token,
      body: { amount: 10, method: 'card' },
    });
    assert.equal(limited.status, 429);
    assert.equal(limited.data.code, 'RATE_LIMIT_EXCEEDED');
  });
});
