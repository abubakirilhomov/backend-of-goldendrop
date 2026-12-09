const clients = new Set();

/**
 * Registers an active Case Battles SSE response stream and returns a cleanup callback.
 */
export function addBattleSseClient(res, battleId = null) {
  const client = { res, battleId: battleId ? String(battleId) : null };
  clients.add(client);
  return () => {
    clients.delete(client);
  };
}

/**
 * Broadcasts a Case Battle event to all matching connected SSE clients.
 */
export function broadcastBattleEvent(eventName, data, battleId = null) {
  if (clients.size === 0) return;
  const targetId = battleId ? String(battleId) : null;
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;

  for (const client of clients) {
    if (client.battleId && targetId && client.battleId !== targetId) {
      continue;
    }
    try {
      client.res.write(payload);
    } catch {
      clients.delete(client);
    }
  }
}

export function getBattleStreamClientsCount() {
  return clients.size;
}
