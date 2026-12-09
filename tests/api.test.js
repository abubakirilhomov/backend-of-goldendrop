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

  it('Skin Upgrader: GET /upgrade/targets and POST /upgrade', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'UpgraderUser', email: 'upgrade@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    await apiRequest('/user/deposit', {
      method: 'POST',
      token,
      body: { amount: 2000, method: 'card' },
    });

    const openRes = await apiRequest('/cases/fracture-case/open', {
      method: 'POST',
      token,
    });
    assert.equal(openRes.status, 200);
    const wonItem = openRes.data.wonSkin;

    const targetsRes = await apiRequest(`/upgrade/targets?basePrice=${wonItem.price}&multiplier=2`);
    assert.equal(targetsRes.status, 200);
    assert.equal(targetsRes.data.success, true);
    assert.ok(Array.isArray(targetsRes.data.targets));

    const upgradeRes = await apiRequest('/upgrade', {
      method: 'POST',
      token,
      body: { itemIds: [wonItem.id], multiplier: 2 },
    });
    assert.equal(upgradeRes.status, 200);
    assert.equal(upgradeRes.data.success, true);
    assert.equal(typeof upgradeRes.data.won, 'boolean');
    assert.ok(upgradeRes.data.chance >= 1 && upgradeRes.data.chance <= 80);

    // Staked item must be removed from inventory
    const invRes = await apiRequest('/inventory', { token });
    assert.equal(invRes.data.data.some((i) => i.id === wonItem.id), false);

    // Upgrade transaction must be recorded
    const txnRes = await apiRequest('/user/transactions', { token });
    assert.ok(txnRes.data.data.some((t) => t.type === 'upgrade'));
  });

  it('Case Battles: create, join, start, and award winner', async () => {
    const reg1 = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'BattleUser1', email: 'battle1@example.com', password: 'password123' },
    });
    const reg2 = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'BattleUser2', email: 'battle2@example.com', password: 'password123' },
    });
    const token1 = reg1.data.token;
    const token2 = reg2.data.token;

    const createRes = await apiRequest('/battles', {
      method: 'POST',
      token: token1,
      body: { mode: '1v1', caseIds: ['fracture-case'] },
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.data.battle.status, 'waiting');
    const battleId = createRes.data.battle.id;

    const listRes = await apiRequest('/battles?status=waiting');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.data.battles.some((b) => b.id === battleId));

    const joinRes = await apiRequest(`/battles/${battleId}/join`, {
      method: 'POST',
      token: token2,
    });
    assert.equal(joinRes.status, 200);
    assert.equal(joinRes.data.battle.participants.length, 2);

    const startRes = await apiRequest(`/battles/${battleId}/start`, {
      method: 'POST',
      token: token1,
    });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.data.battle.status, 'finished');
    assert.ok(startRes.data.battle.winnerId);
    assert.equal(startRes.data.battle.rounds.length, 1);

    // Also verify 1v1 battle with bot auto-fill
    const botBattleRes = await apiRequest('/battles', {
      method: 'POST',
      token: token1,
      body: { mode: '1v1', caseIds: ['fracture-case'] },
    });
    assert.equal(botBattleRes.status, 201);
    const botStartRes = await apiRequest(`/battles/${botBattleRes.data.battle.id}/start`, {
      method: 'POST',
      token: token1,
    });
    assert.equal(botStartRes.status, 200);
    assert.equal(botStartRes.data.battle.participants.some((p) => p.isBot), true);
  });

  it('Admin API: 403 for regular user, CRUD cases/promo and balance adjustment for admin', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'NormalUser', email: 'normal@example.com', password: 'password123' },
    });
    const userToken = reg.data.token;
    const userId = reg.data.user.id;

    // Regular user gets 403 FORBIDDEN
    const forbidden = await apiRequest('/admin/cases', { token: userToken });
    assert.equal(forbidden.status, 403);
    assert.equal(forbidden.data.code, 'FORBIDDEN');

    // Promote user to admin in DB
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(userId);

    // Create case
    const createCase = await apiRequest('/admin/cases', {
      method: 'POST',
      token: userToken,
      body: {
        id: 'admin-test-case',
        name: 'Admin Test Case',
        price: 250,
        category: 'special',
      },
    });
    assert.equal(createCase.status, 201);
    assert.equal(createCase.data.case.name, 'Admin Test Case');

    // Update case
    const patchCase = await apiRequest('/admin/cases/admin-test-case', {
      method: 'PATCH',
      token: userToken,
      body: { price: 300 },
    });
    assert.equal(patchCase.status, 200);
    assert.equal(patchCase.data.case.price, 300);

    // Create promo
    const createPromo = await apiRequest('/admin/promo', {
      method: 'POST',
      token: userToken,
      body: { code: 'ADMIN999', reward: 999, maxUses: 5 },
    });
    assert.equal(createPromo.status, 201);
    const promoId = createPromo.data.promo.id;

    // Delete promo & case
    const delPromo = await apiRequest(`/admin/promo/${promoId}`, {
      method: 'DELETE',
      token: userToken,
    });
    assert.equal(delPromo.status, 200);

    const delCase = await apiRequest('/admin/cases/admin-test-case', {
      method: 'DELETE',
      token: userToken,
    });
    assert.equal(delCase.status, 200);

    // Adjust user balance
    const adjBalance = await apiRequest(`/admin/users/${userId}/balance`, {
      method: 'POST',
      token: userToken,
      body: { amount: 500, mode: 'add', reason: 'Бонус от админа' },
    });
    assert.equal(adjBalance.status, 200);
    assert.equal(adjBalance.data.user.balance, 1500);
  });

  it('OpenAPI Docs, Leaderboard, Notifications, and Health Details', async () => {
    // 1. OpenAPI JSON and Swagger UI HTML
    const specRes = await apiRequest('/openapi.json');
    assert.equal(specRes.status, 200);
    assert.equal(specRes.data.openapi, '3.0.3');
    assert.ok(specRes.data.paths['/upgrade']);

    const docsRes = await fetch(`${baseUrl}/docs`);
    assert.equal(docsRes.status, 200);
    const docsHtml = await docsRes.text();
    assert.match(docsHtml, /SwaggerUIBundle/);

    // 2. Leaderboard (public, no email leaked)
    const lbRes = await apiRequest('/leaderboard?sort=inventory_value&limit=10');
    assert.equal(lbRes.status, 200);
    assert.equal(lbRes.data.success, true);
    assert.ok(Array.isArray(lbRes.data.leaderboard));
    if (lbRes.data.leaderboard.length > 0) {
      assert.equal(lbRes.data.leaderboard[0].rank, 1);
      assert.equal(lbRes.data.leaderboard[0].email, undefined);
    }

    // 3. Notifications (promo redeem triggers notification, PATCH /read marks read)
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'NotifUser', email: 'notif@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    await apiRequest('/promo/redeem', {
      method: 'POST',
      token,
      body: { code: 'GOLDENDROP' },
    });

    const ntfRes = await apiRequest('/notifications', { token });
    assert.equal(ntfRes.status, 200);
    assert.ok(ntfRes.data.unreadCount >= 1);
    assert.equal(ntfRes.data.notifications[0].type, 'promo_redeem');

    const readRes = await apiRequest('/notifications/read', {
      method: 'PATCH',
      token,
      body: {},
    });
    assert.equal(readRes.status, 200);
    assert.equal(readRes.data.unreadCount, 0);

    // 4. Health Details
    const healthRes = await apiRequest('/health/details');
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.data.status, 'ok');
    assert.ok(healthRes.data.usersCount >= 1);
    assert.ok(healthRes.data.casesCount >= 1);
  });

  it('JWT Refresh Rotation & Logout: old token revoked on refresh and logout', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'RotateUser', email: 'rotate@example.com', password: 'password123' },
    });
    assert.equal(reg.status, 201);
    const firstRefresh = reg.data.refreshToken;

    const rotated = await apiRequest('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: firstRefresh },
    });
    assert.equal(rotated.status, 200);
    assert.ok(rotated.data.refreshToken);
    assert.notEqual(rotated.data.refreshToken, firstRefresh);

    // Old refresh token must be rejected
    const reuseOld = await apiRequest('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: firstRefresh },
    });
    assert.equal(reuseOld.status, 401);
    assert.equal(reuseOld.data.code, 'TOKEN_REVOKED');

    // Logout revokes current refresh token
    const logoutRes = await apiRequest('/auth/logout', {
      method: 'POST',
      body: { refreshToken: rotated.data.refreshToken },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await apiRequest('/auth/refresh', {
      method: 'POST',
      body: { refreshToken: rotated.data.refreshToken },
    });
    assert.equal(afterLogout.status, 401);
  });

  it('Achievements: unlock first_case and claim reward', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'AchUser', email: 'ach@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    const openRes = await apiRequest('/cases/fracture-case/open', {
      method: 'POST',
      token,
    });
    assert.equal(openRes.status, 200);

    const listRes = await apiRequest('/achievements', { token });
    assert.equal(listRes.status, 200);
    const firstCase = listRes.data.achievements.find((a) => a.id === 'ach-first-case');
    assert.equal(firstCase.unlocked, true);
    assert.equal(firstCase.claimed, false);

    const claimRes = await apiRequest('/achievements/ach-first-case/claim', {
      method: 'POST',
      token,
    });
    assert.equal(claimRes.status, 200);
    assert.equal(claimRes.data.reward, 100);

    const repeatClaim = await apiRequest('/achievements/ach-first-case/claim', {
      method: 'POST',
      token,
    });
    assert.equal(repeatClaim.status, 409);
    assert.equal(repeatClaim.data.code, 'ALREADY_CLAIMED');
  });

  it('Referrals: register with referralCode grants bonuses and updates stats', async () => {
    const regA = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'RefOwner', email: 'refowner@example.com', password: 'password123' },
    });
    const tokenA = regA.data.token;

    const refInfo = await apiRequest('/referrals', { token: tokenA });
    assert.equal(refInfo.status, 200);
    assert.ok(refInfo.data.referralCode);

    const regB = await apiRequest('/auth/register', {
      method: 'POST',
      body: {
        username: 'RefNewcomer',
        email: 'refnew@example.com',
        password: 'password123',
        referralCode: refInfo.data.referralCode,
      },
    });
    assert.equal(regB.status, 201);
    assert.equal(regB.data.user.balance, 1200);

    const refAfter = await apiRequest('/referrals', { token: tokenA });
    assert.equal(refAfter.data.invitedCount, 1);
    assert.equal(refAfter.data.totalEarned, 300);
  });

  it('Provably Fair: get seeds, update clientSeed, and verify roll', async () => {
    const reg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'FairUser', email: 'fair@example.com', password: 'password123' },
    });
    const token = reg.data.token;

    const getFair = await apiRequest('/fairness', { token });
    assert.equal(getFair.status, 200);
    assert.ok(getFair.data.serverSeedHash);
    assert.ok(getFair.data.clientSeed);

    const putSeed = await apiRequest('/fairness/client-seed', {
      method: 'PUT',
      token,
      body: { clientSeed: 'my-custom-seed' },
    });
    assert.equal(putSeed.status, 200);
    assert.equal(putSeed.data.clientSeed, 'my-custom-seed');

    const verify1 = await apiRequest('/fairness/verify', {
      method: 'POST',
      body: { serverSeed: 'demo-server-seed', clientSeed: 'my-custom-seed', nonce: 1 },
    });
    const verify2 = await apiRequest('/fairness/verify', {
      method: 'POST',
      body: { serverSeed: 'demo-server-seed', clientSeed: 'my-custom-seed', nonce: 1 },
    });
    assert.equal(verify1.status, 200);
    assert.equal(verify1.data.hash, verify2.data.hash);
    assert.equal(verify1.data.roll, verify2.data.roll);
  });

  it('Case Battles SSE Stream emits created, joined, round, and finished events', async () => {
    const p1 = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'BattleSse1', email: 'battlesse1@example.com', password: 'password123' },
    });
    const p2 = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'BattleSse2', email: 'battlesse2@example.com', password: 'password123' },
    });

    const controller = new AbortController();
    const sseRes = await fetch(`${baseUrl}/battles/stream`, { signal: controller.signal });
    assert.equal(sseRes.status, 200);

    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    let sseText = '';

    async function waitForPattern(pattern) {
      while (!pattern.test(sseText)) {
        const { value, done } = await reader.read();
        if (done) break;
        sseText += decoder.decode(value, { stream: true });
      }
      assert.match(sseText, pattern);
    }

    await waitForPattern(/event: connected/);

    const createRes = await apiRequest('/battles', {
      method: 'POST',
      token: p1.data.token,
      body: { mode: '1v1', caseIds: ['fracture-case'] },
    });
    assert.equal(createRes.status, 201);
    const battleId = createRes.data.battle.id;
    await waitForPattern(/event: battle_created/);

    const joinRes = await apiRequest(`/battles/${battleId}/join`, {
      method: 'POST',
      token: p2.data.token,
    });
    assert.equal(joinRes.status, 200);
    await waitForPattern(/event: battle_joined/);

    const startRes = await apiRequest(`/battles/${battleId}/start`, {
      method: 'POST',
      token: p1.data.token,
      body: { fillWithBots: false },
    });
    assert.equal(startRes.status, 200);
    await waitForPattern(/event: battle_round/);
    await waitForPattern(/event: battle_finished/);

    controller.abort();
  });

  it('Admin Audit Logs: records case, promo, and balance actions with pagination and filter', async () => {
    const regUser = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'AuditRegular', email: 'auditreg@example.com', password: 'password123' },
    });
    const forbiddenRes = await apiRequest('/admin/audit-logs', { token: regUser.data.token });
    assert.equal(forbiddenRes.status, 403);

    const adminReg = await apiRequest('/auth/register', {
      method: 'POST',
      body: { username: 'AuditAdmin', email: 'auditadmin@example.com', password: 'password123' },
    });
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(adminReg.data.user.id);
    const adminToken = adminReg.data.token;

    const createCase = await apiRequest('/admin/cases', {
      method: 'POST',
      token: adminToken,
      body: { name: 'Audit Test Case', price: 150 },
    });
    assert.equal(createCase.status, 201);

    const createPromo = await apiRequest('/admin/promo', {
      method: 'POST',
      token: adminToken,
      body: { code: 'AUDIT50', reward: 50, maxUses: 5 },
    });
    assert.equal(createPromo.status, 201);

    const adjustBal = await apiRequest(`/admin/users/${regUser.data.user.id}/balance`, {
      method: 'POST',
      token: adminToken,
      body: { amount: 250, mode: 'add', reason: 'Audit test bonus' },
    });
    assert.equal(adjustBal.status, 200);

    const logsAll = await apiRequest('/admin/audit-logs?page=1&limit=2', { token: adminToken });
    assert.equal(logsAll.status, 200);
    assert.equal(logsAll.data.logs.length, 2);
    assert.equal(logsAll.data.pagination.page, 1);
    assert.equal(logsAll.data.pagination.limit, 2);
    assert.ok(logsAll.data.pagination.total >= 3);

    const logsFiltered = await apiRequest('/admin/audit-logs?action=balance_adjust', {
      token: adminToken,
    });
    assert.equal(logsFiltered.status, 200);
    assert.ok(logsFiltered.data.logs.length >= 1);
    assert.ok(logsFiltered.data.logs.every((l) => l.action === 'balance_adjust'));
    assert.equal(logsFiltered.data.logs[0].targetId, regUser.data.user.id);
  });
});
