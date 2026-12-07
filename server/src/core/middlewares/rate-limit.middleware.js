// General request rate limits for the public API, so one client can't flood it.
//
// Counters live in this process's memory (fixed windows): no database work per request.
// With several server processes each keeps its own counters, so a client gets up to
// `max` per process; swap in a shared store (e.g. Redis) through `store` when that matters.
// Sign-in and similar sensitive routes keep their own stricter, database-backed limits.
//
// Behind a proxy (nginx, a load balancer) set TRUST_PROXY_HOPS, or every request looks like
// it comes from the proxy and all players share one limit.

/** Keys tracked at most; past this, expired windows are dropped, then everything (fail open). */
const MAX_KEYS = 100_000;

/** A fixed-window counter store kept in memory. `hit` counts one request and returns the window. */
export const createMemoryStore = ({ now = Date.now } = {}) => {
  const windows = new Map();
  const sweep = () => {
    const at = now();
    for (const [key, window] of windows) if (window.resetAt <= at) windows.delete(key);
  };
  return {
    hit(key, windowMs) {
      const at = now();
      let window = windows.get(key);
      if (!window || window.resetAt <= at) {
        if (!window && windows.size >= MAX_KEYS) {
          sweep();
          if (windows.size >= MAX_KEYS) windows.clear();
        }
        window = { count: 0, resetAt: at + windowMs };
        windows.set(key, window);
      }
      window.count += 1;
      return { count: window.count, resetAt: window.resetAt };
    },
    /** The key's count in its current window, without counting a request (0 once it expired). */
    count(key) {
      const window = windows.get(key);
      return window && window.resetAt > now() ? window.count : 0;
    },
    sweep,
    size: () => windows.size,
  };
};

/**
 * Middleware allowing `max` requests per `windowMs` per key (the client IP by default).
 * Sends the standard `RateLimit-*` headers; over the limit it answers 429 with `Retry-After`.
 * `skip(req)` leaves a request out.
 */
export const createRateLimit = ({ name, windowMs, max, store = createMemoryStore(), keyOf = (req) => req.ip || 'unknown', skip = () => false, now = Date.now }) => (req, res, next) => {
  if (skip(req)) return next();
  const { count, resetAt } = store.hit(`${name}:${keyOf(req)}`, windowMs);
  const resetSeconds = Math.max(0, Math.ceil((resetAt - now()) / 1000));
  res.setHeader('RateLimit-Limit', String(max));
  res.setHeader('RateLimit-Remaining', String(Math.max(0, max - count)));
  res.setHeader('RateLimit-Reset', String(resetSeconds));
  if (count <= max) return next();
  res.setHeader('Retry-After', String(resetSeconds));
  return res.status(429).json({ message: 'Too many requests. Please wait a moment and try again.' });
};

const READ_METHODS = new Set(['GET', 'HEAD']);
const positive = (value, fallback) => {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
};

/**
 * The API's limits per client IP, per minute: reads (GET) and writes (everything else) counted
 * separately. Generous, because many phones on one mobile network can share an IP; tune with
 * RATE_LIMIT_READS_PER_MINUTE and RATE_LIMIT_WRITES_PER_MINUTE. Requests `exempt(req)` accepts
 * are not counted.
 */
export const apiRateLimits = ({ env = process.env, store = createMemoryStore(), exempt = () => false } = {}) => {
  const windowMs = 60_000;
  // `exempt` leaves out routes with limits of their own (e.g. live match watching).
  const notCounted = (req) => req.method === 'OPTIONS' || exempt(req);
  return [
    createRateLimit({
      name: 'read', windowMs, store, max: positive(env.RATE_LIMIT_READS_PER_MINUTE, 300),
      skip: (req) => notCounted(req) || !READ_METHODS.has(req.method),
    }),
    createRateLimit({
      name: 'write', windowMs, store, max: positive(env.RATE_LIMIT_WRITES_PER_MINUTE, 60),
      skip: (req) => notCounted(req) || READ_METHODS.has(req.method),
    }),
  ];
};

/** Drops expired windows every minute so idle clients don't stay in memory. */
export const startRateLimitSweeper = (store) => {
  const timer = setInterval(() => store.sweep(), 60_000);
  timer.unref();
  return timer;
};
