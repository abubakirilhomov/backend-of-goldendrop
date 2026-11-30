const clients = new Set();

/**
 * Registers an active SSE response stream and returns a cleanup callback.
 */
export function addSseClient(res) {
  clients.add(res);
  return () => {
    clients.delete(res);
  };
}

/**
 * Broadcasts a newly dropped item to all connected SSE clients.
 */
export function broadcastLiveDrop(drop) {
  if (clients.size === 0) return;
  const payload = `event: drop\ndata: ${JSON.stringify(drop)}\n\n`;
  for (const res of clients) {
    try {
      res.write(payload);
    } catch {
      clients.delete(res);
    }
  }
}

export function getOnlineConnectionsCount() {
  return clients.size;
}
