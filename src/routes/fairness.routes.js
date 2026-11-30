import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function ensureFairnessSeeds(user) {
  let serverSeed = user.server_seed;
  let clientSeed = user.client_seed;
  const nonce = user.nonce || 0;

  if (!serverSeed || !clientSeed) {
    serverSeed = serverSeed || crypto.randomBytes(32).toString('hex');
    clientSeed = clientSeed || crypto.randomBytes(8).toString('hex');
    db.prepare('UPDATE users SET server_seed = ?, client_seed = ? WHERE id = ?').run(
      serverSeed,
      clientSeed,
      user.id
    );
  }

  return { serverSeed, clientSeed, nonce };
}

export function computeProvablyFairRoll(serverSeed, clientSeed, nonce) {
  const hash = sha256(`${serverSeed}:${clientSeed}:${nonce}`);
  const intVal = Number.parseInt(hash.slice(0, 8), 16);
  const roll = Number(((intVal / 0xffffffff) * 100).toFixed(4));
  return { hash, roll };
}

// GET /api/fairness
router.get('/', requireAuth, (req, res) => {
  const { serverSeed, clientSeed, nonce } = ensureFairnessSeeds(req.user);
  res.json({
    success: true,
    serverSeedHash: sha256(serverSeed),
    clientSeed,
    nonce,
  });
});

// PUT /api/fairness/client-seed
router.put('/client-seed', requireAuth, (req, res) => {
  const rawSeed = req.body?.clientSeed;
  if (!rawSeed || typeof rawSeed !== 'string' || rawSeed.trim().length < 3 || rawSeed.trim().length > 64) {
    return res.status(400).json({
      success: false,
      message: 'clientSeed должен содержать от 3 до 64 символов',
      code: 'VALIDATION_ERROR',
    });
  }

  const nextClientSeed = rawSeed.trim();
  const { serverSeed, nonce } = ensureFairnessSeeds(req.user);
  db.prepare('UPDATE users SET client_seed = ? WHERE id = ?').run(nextClientSeed, req.user.id);

  res.json({
    success: true,
    serverSeedHash: sha256(serverSeed),
    clientSeed: nextClientSeed,
    nonce,
  });
});

// POST /api/fairness/verify
router.post('/verify', (req, res) => {
  const { serverSeed, clientSeed, nonce = 0 } = req.body || {};

  if (!serverSeed || !clientSeed || !Number.isFinite(Number(nonce))) {
    return res.status(400).json({
      success: false,
      message: 'Укажите serverSeed, clientSeed и числовой nonce',
      code: 'VALIDATION_ERROR',
    });
  }

  const { hash, roll } = computeProvablyFairRoll(String(serverSeed), String(clientSeed), Number(nonce));
  res.json({
    success: true,
    serverSeedHash: sha256(String(serverSeed)),
    hash,
    roll,
  });
});

export default router;
