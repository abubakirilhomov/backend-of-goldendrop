import { Router } from 'express';
import { db, runInTransaction } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import { generateId, rollCaseItem } from '../utils/cs2.js';
import { createNotification } from '../utils/notifications.js';
import { addBattleSseClient, broadcastBattleEvent } from '../utils/battleStream.js';

const router = Router();
const MODE_PLAYERS = {
  '1v1': 2,
  '1v1v1': 3,
};

const battleLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  message: 'Слишком частые действия в кейс-баттлах. Подождите немного.',
});

function formatBattle(battleRow) {
  const participants = db
    .prepare('SELECT * FROM battle_participants WHERE battle_id = ? ORDER BY slot ASC')
    .all(battleRow.id);

  const caseIds = JSON.parse(battleRow.case_ids_json);
  const uniqueCaseIds = [...new Set(caseIds)];
  const placeholders = uniqueCaseIds.map(() => '?').join(',');
  const caseRows =
    uniqueCaseIds.length > 0
      ? db.prepare(`SELECT id, name, image, price FROM cases WHERE id IN (${placeholders})`).all(...uniqueCaseIds)
      : [];
  const caseMap = new Map(caseRows.map((c) => [c.id, c]));

  return {
    id: battleRow.id,
    creatorId: battleRow.creator_id,
    mode: battleRow.mode,
    maxPlayers: battleRow.max_players,
    caseIds,
    cases: caseIds.map((cid) => caseMap.get(cid) || { id: cid }),
    entryCost: battleRow.entry_cost,
    status: battleRow.status,
    winnerId: battleRow.winner_id || null,
    totalPot: battleRow.total_pot,
    rounds: battleRow.rounds_json ? JSON.parse(battleRow.rounds_json) : [],
    participants: participants.map((p) => ({
      id: p.id,
      userId: p.user_id || null,
      isBot: Boolean(p.is_bot),
      username: p.username,
      avatar: p.avatar,
      slot: p.slot,
      totalValue: p.total_value,
      drops: p.drops_json ? JSON.parse(p.drops_json) : [],
      joinedAt: p.joined_at,
    })),
    createdAt: battleRow.created_at,
    startedAt: battleRow.started_at || null,
    finishedAt: battleRow.finished_at || null,
  };
}

// GET /api/battles/stream
router.get('/stream', (req, res) => {
  const battleId = req.query.battleId ? String(req.query.battleId) : null;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`event: connected\ndata: ${JSON.stringify({ status: 'ok', battleId })}\n\n`);

  const removeClient = addBattleSseClient(res, battleId);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      removeClient();
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    removeClient();
  });
});

// GET /api/battles
router.get('/', (req, res) => {
  const { status, limit = 30 } = req.query;
  const maxLimit = Math.min(100, Math.max(1, Number(limit) || 30));

  let rows;
  if (status && ['waiting', 'finished'].includes(String(status))) {
    rows = db
      .prepare('SELECT * FROM battles WHERE status = ? ORDER BY created_at DESC LIMIT ?')
      .all(String(status), maxLimit);
  } else {
    rows = db
      .prepare('SELECT * FROM battles ORDER BY created_at DESC LIMIT ?')
      .all(maxLimit);
  }

  res.json({
    success: true,
    battles: rows.map(formatBattle),
  });
});

// POST /api/battles
router.post('/', requireAuth, battleLimiter, (req, res) => {
  const { mode = '1v1', caseIds } = req.body || {};

  if (!MODE_PLAYERS[mode]) {
    return res.status(400).json({
      success: false,
      message: 'Допустимые режимы: 1v1, 1v1v1',
      code: 'INVALID_MODE',
    });
  }

  if (!Array.isArray(caseIds) || caseIds.length === 0 || caseIds.length > 10) {
    return res.status(400).json({
      success: false,
      message: 'Укажите от 1 до 10 кейсов (caseIds)',
      code: 'INVALID_CASES',
    });
  }

  try {
    const battle = runInTransaction(() => {
      const uniqueIds = [...new Set(caseIds.map(String))];
      const placeholders = uniqueIds.map(() => '?').join(',');
      const caseRows = db
        .prepare(`SELECT * FROM cases WHERE id IN (${placeholders})`)
        .all(...uniqueIds);
      const caseMap = new Map(caseRows.map((c) => [c.id, c]));

      let entryCost = 0;
      for (const cid of caseIds) {
        const c = caseMap.get(String(cid));
        if (!c) {
          const err = new Error(`Кейс ${cid} не найден`);
          err.statusCode = 404;
          err.code = 'CASE_NOT_FOUND';
          throw err;
        }
        entryCost += c.price;
      }

      const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      if (freshUser.balance < entryCost) {
        const err = new Error(`Недостаточно средств. Требуется ${entryCost} монет`);
        err.statusCode = 400;
        err.code = 'INSUFFICIENT_BALANCE';
        throw err;
      }

      const newBalance = freshUser.balance - entryCost;
      const now = new Date().toISOString();
      const battleId = generateId('btl');

      db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, req.user.id);

      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'battle_join', ?, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        req.user.id,
        -entryCost,
        newBalance,
        `Создание кейс-баттла (${mode})`,
        JSON.stringify({ battleId, mode, caseIds }),
        now
      );

      db.prepare(`
        INSERT INTO battles (id, creator_id, mode, max_players, case_ids_json, entry_cost, status, total_pot, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'waiting', ?, ?)
      `).run(
        battleId,
        req.user.id,
        mode,
        MODE_PLAYERS[mode],
        JSON.stringify(caseIds.map(String)),
        entryCost,
        entryCost,
        now
      );

      db.prepare(`
        INSERT INTO battle_participants (id, battle_id, user_id, is_bot, username, avatar, slot, total_value, joined_at)
        VALUES (?, ?, ?, 0, ?, ?, 1, 0, ?)
      `).run(generateId('bp'), battleId, req.user.id, freshUser.username, freshUser.avatar, now);

      const created = db.prepare('SELECT * FROM battles WHERE id = ?').get(battleId);
      return formatBattle(created);
    });

    broadcastBattleEvent('battle_created', { battleId: battle.id, battle }, battle.id);
    res.status(201).json({ success: true, battle });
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

// POST /api/battles/:id/join
router.post('/:id/join', requireAuth, battleLimiter, (req, res) => {
  try {
    const battle = runInTransaction(() => {
      const battleRow = db.prepare('SELECT * FROM battles WHERE id = ?').get(req.params.id);
      if (!battleRow) {
        const err = new Error('Баттл не найден');
        err.statusCode = 404;
        err.code = 'BATTLE_NOT_FOUND';
        throw err;
      }

      if (battleRow.status !== 'waiting') {
        const err = new Error('Баттл уже начался или завершён');
        err.statusCode = 400;
        err.code = 'BATTLE_ALREADY_STARTED';
        throw err;
      }

      const participants = db
        .prepare('SELECT * FROM battle_participants WHERE battle_id = ? ORDER BY slot ASC')
        .all(battleRow.id);

      if (participants.some((p) => p.user_id === req.user.id)) {
        const err = new Error('Вы уже участвуете в этом баттле');
        err.statusCode = 400;
        err.code = 'ALREADY_IN_BATTLE';
        throw err;
      }

      if (participants.length >= battleRow.max_players) {
        const err = new Error('Комната заполнена');
        err.statusCode = 400;
        err.code = 'BATTLE_FULL';
        throw err;
      }

      const freshUser = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
      if (freshUser.balance < battleRow.entry_cost) {
        const err = new Error(`Недостаточно средств. Требуется ${battleRow.entry_cost} монет`);
        err.statusCode = 400;
        err.code = 'INSUFFICIENT_BALANCE';
        throw err;
      }

      const newBalance = freshUser.balance - battleRow.entry_cost;
      const now = new Date().toISOString();
      const nextSlot = participants.length + 1;

      db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, req.user.id);
      db.prepare('UPDATE battles SET total_pot = total_pot + ? WHERE id = ?').run(
        battleRow.entry_cost,
        battleRow.id
      );

      db.prepare(`
        INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
        VALUES (?, ?, 'battle_join', ?, ?, ?, ?, ?)
      `).run(
        generateId('txn'),
        req.user.id,
        -battleRow.entry_cost,
        newBalance,
        `Вход в кейс-баттл #${battleRow.id}`,
        JSON.stringify({ battleId: battleRow.id }),
        now
      );

      db.prepare(`
        INSERT INTO battle_participants (id, battle_id, user_id, is_bot, username, avatar, slot, total_value, joined_at)
        VALUES (?, ?, ?, 0, ?, ?, ?, 0, ?)
      `).run(generateId('bp'), battleRow.id, req.user.id, freshUser.username, freshUser.avatar, nextSlot, now);

      const updated = db.prepare('SELECT * FROM battles WHERE id = ?').get(battleRow.id);
      return formatBattle(updated);
    });

    const joinedParticipant =
      battle.participants.find((p) => p.userId === req.user.id) ||
      battle.participants[battle.participants.length - 1];
    broadcastBattleEvent(
      'battle_joined',
      { battleId: battle.id, participant: joinedParticipant, battle },
      battle.id
    );

    res.json({ success: true, battle });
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

// POST /api/battles/:id/start
router.post('/:id/start', requireAuth, battleLimiter, (req, res) => {
  const fillWithBots = req.body?.fillWithBots !== false;

  try {
    const battle = runInTransaction(() => {
      const battleRow = db.prepare('SELECT * FROM battles WHERE id = ?').get(req.params.id);
      if (!battleRow) {
        const err = new Error('Баттл не найден');
        err.statusCode = 404;
        err.code = 'BATTLE_NOT_FOUND';
        throw err;
      }

      if (battleRow.status !== 'waiting') {
        const err = new Error('Баттл уже завершён');
        err.statusCode = 400;
        err.code = 'BATTLE_ALREADY_STARTED';
        throw err;
      }

      if (battleRow.creator_id !== req.user.id) {
        const err = new Error('Только создатель может запустить баттл');
        err.statusCode = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }

      const now = new Date().toISOString();
      let participants = db
        .prepare('SELECT * FROM battle_participants WHERE battle_id = ? ORDER BY slot ASC')
        .all(battleRow.id);

      if (participants.length < battleRow.max_players) {
        if (!fillWithBots) {
          const err = new Error('Недостаточно игроков для старта баттла');
          err.statusCode = 400;
          err.code = 'NOT_ENOUGH_PLAYERS';
          throw err;
        }

        const insertBot = db.prepare(`
          INSERT INTO battle_participants (id, battle_id, user_id, is_bot, username, avatar, slot, total_value, joined_at)
          VALUES (?, ?, NULL, 1, ?, ?, ?, 0, ?)
        `);

        for (let slot = participants.length + 1; slot <= battleRow.max_players; slot++) {
          insertBot.run(
            generateId('bp'),
            battleRow.id,
            `Bot #${slot}`,
            `https://api.dicebear.com/9.x/bottts-neutral/svg?seed=bot-${battleRow.id}-${slot}`,
            slot,
            now
          );
        }

        participants = db
          .prepare('SELECT * FROM battle_participants WHERE battle_id = ? ORDER BY slot ASC')
          .all(battleRow.id);
      }

      const caseIds = JSON.parse(battleRow.case_ids_json);
      const rounds = [];
      const participantTotals = new Map(participants.map((p) => [p.id, 0]));
      const participantDrops = new Map(participants.map((p) => [p.id, []]));
      const allRolledItems = [];

      for (let rIdx = 0; rIdx < caseIds.length; rIdx++) {
        const caseId = caseIds[rIdx];
        const caseRow = db.prepare('SELECT * FROM cases WHERE id = ?').get(caseId);
        const contents = db.prepare('SELECT * FROM case_contents WHERE case_id = ?').all(caseId);
        const roundRolls = [];

        for (const p of participants) {
          const rolled = rollCaseItem(contents);
          allRolledItems.push(rolled);
          participantTotals.set(p.id, participantTotals.get(p.id) + rolled.price);
          const dropSummary = {
            skinId: rolled.skin.skin_id,
            skinName: rolled.skin.name,
            weapon: rolled.skin.weapon,
            rarity: rolled.skin.rarity,
            condition: rolled.condition,
            float: rolled.float,
            statTrak: rolled.statTrak,
            price: rolled.price,
            image: rolled.skin.image,
          };
          participantDrops.get(p.id).push(dropSummary);
          roundRolls.push({
            participantId: p.id,
            slot: p.slot,
            username: p.username,
            drop: dropSummary,
          });
        }

        rounds.push({
          round: rIdx + 1,
          caseId,
          caseName: caseRow?.name || caseId,
          rolls: roundRolls,
        });
      }

      // Update each participant's total_value and drops_json
      const updateParticipant = db.prepare(
        'UPDATE battle_participants SET total_value = ?, drops_json = ? WHERE id = ?'
      );
      for (const p of participants) {
        updateParticipant.run(
          participantTotals.get(p.id),
          JSON.stringify(participantDrops.get(p.id)),
          p.id
        );
      }

      // Determine winner (highest totalValue)
      let winner = participants[0];
      for (const p of participants) {
        if (participantTotals.get(p.id) > participantTotals.get(winner.id)) {
          winner = p;
        }
      }

      const totalBattleValue = allRolledItems.reduce((sum, item) => sum + item.price, 0);

      // Award all rolled items to winner if real user
      if (!winner.is_bot && winner.user_id) {
        const insertInv = db.prepare(`
          INSERT INTO inventory_items (
            id, user_id, skin_id, skin_name, weapon, category, image, rarity, collection,
            condition, condition_full, float_val, pattern, stat_trak, price, obtained_at, source, is_listed, listing_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Case Battle', 0, NULL)
        `);

        for (const rolled of allRolledItems) {
          insertInv.run(
            generateId('inv'),
            winner.user_id,
            rolled.skin.skin_id,
            rolled.skin.name,
            rolled.skin.weapon,
            rolled.skin.category,
            rolled.skin.image,
            rolled.skin.rarity,
            rolled.skin.collection,
            rolled.condition,
            rolled.conditionFull,
            rolled.float,
            rolled.pattern,
            rolled.statTrak ? 1 : 0,
            rolled.price,
            now
          );
        }

        const winnerUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(winner.user_id);
        db.prepare(`
          UPDATE users
          SET cases_opened = cases_opened + ?, total_drop_value = total_drop_value + ?
          WHERE id = ?
        `).run(caseIds.length, totalBattleValue, winner.user_id);

        db.prepare(`
          INSERT INTO transactions (id, user_id, type, amount, balance_after, description, metadata_json, created_at)
          VALUES (?, ?, 'battle_win', 0, ?, ?, ?, ?)
        `).run(
          generateId('txn'),
          winner.user_id,
          winnerUser.balance,
          `Победа в кейс-баттле #${battleRow.id} (${allRolledItems.length} скинов на ${totalBattleValue} монет)`,
          JSON.stringify({
            battleId: battleRow.id,
            itemsWon: allRolledItems.length,
            totalValue: totalBattleValue,
          }),
          now
        );

        createNotification(winner.user_id, {
          type: 'battle_win',
          title: 'Победа в кейс-баттле',
          message: `Вы выиграли кейс-баттл #${battleRow.id} и получили ${allRolledItems.length} скинов на сумму ${totalBattleValue} монет!`,
        });
      }

      const winnerIdentifier = winner.user_id || winner.id;
      db.prepare(`
        UPDATE battles
        SET status = 'finished', winner_id = ?, total_pot = ?, rounds_json = ?, started_at = ?, finished_at = ?
        WHERE id = ?
      `).run(winnerIdentifier, totalBattleValue, JSON.stringify(rounds), now, now, battleRow.id);

      const finished = db.prepare('SELECT * FROM battles WHERE id = ?').get(battleRow.id);
      return formatBattle(finished);
    });

    for (const round of battle.rounds) {
      broadcastBattleEvent(
        'battle_round',
        {
          battleId: battle.id,
          round: round.round,
          caseId: round.caseId,
          caseName: round.caseName,
          rolls: round.rolls,
        },
        battle.id
      );
    }
    broadcastBattleEvent(
      'battle_finished',
      {
        battleId: battle.id,
        winnerId: battle.winnerId,
        totalPot: battle.totalPot,
        battle,
      },
      battle.id
    );

    res.json({ success: true, battle });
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

export default router;
