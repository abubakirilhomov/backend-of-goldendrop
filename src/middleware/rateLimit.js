const activeStores = new Set();

/**
 * Creates a lightweight in-memory fixed-window rate limiter middleware.
 */
export function createRateLimiter({
  windowMs = 60_000,
  max = 20,
  message = 'Слишком много запросов. Попробуйте позже.',
  keyGenerator = (req) => req.user?.id || req.ip || 'anonymous',
} = {}) {
  const hits = new Map();
  activeStores.add(hits);

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    const key = String(keyGenerator(req));
    let entry = hits.get(key);

    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(remaining));
    res.setHeader('X-RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message,
        code: 'RATE_LIMIT_EXCEEDED',
        retryAfter: retryAfterSec,
      });
    }

    return next();
  };
}

export function resetAllRateLimiters() {
  for (const store of activeStores) {
    store.clear();
  }
}
