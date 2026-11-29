import { createHash } from 'node:crypto';
import prisma from '../config/db.js';

const cleanupTimer = setInterval(() => {
  void prisma.authRateLimitBucket.deleteMany({ where: { resetAt: { lte: new Date() } } }).catch(() => {});
}, 60_000);
cleanupTimer.unref();

const hashKey = (key) => createHash('sha256')
  .update(String(key))
  .digest('hex');

const accountKey = (email) => hashKey(`account:${String(email || '').trim().toLowerCase()}`);

const consume = async (key, max, windowMs, now) => {
  const storedKey = hashKey(key);
  const resetAt = new Date(now + windowMs);
  const rows = await prisma.$queryRaw`
    INSERT INTO "AuthRateLimitBucket" ("key", count, "resetAt")
    VALUES (${storedKey}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      count = CASE
        WHEN "AuthRateLimitBucket"."resetAt" <= ${new Date(now)} THEN 1
        ELSE "AuthRateLimitBucket".count + 1
      END,
      "resetAt" = CASE
        WHEN "AuthRateLimitBucket"."resetAt" <= ${new Date(now)} THEN ${resetAt}
        ELSE "AuthRateLimitBucket"."resetAt"
      END
    RETURNING count, "resetAt"
  `;
  return { allowed: rows[0].count <= max, resetAt: rows[0].resetAt.getTime() };
};

const rateLimit = ({ keys, message = 'Too many requests. Try again later.' }) => (req, res, next) => {
  const now = Date.now();
  void (async () => {
    try {
      const checks = await Promise.all(keys(req).map(({ key, max, windowMs }) => consume(key, max, windowMs, now)));
      if (checks.every(({ allowed }) => allowed)) return next();

      const retryAfter = Math.max(1, Math.ceil((Math.max(...checks.map(({ resetAt }) => resetAt)) - now) / 1000));
      res.set('Retry-After', String(retryAfter));
      return res.status(429).json({ message });
    } catch {
      return res.status(503).json({ message: 'Authentication service is temporarily unavailable.' });
    }
  })();
};

const ipKey = (req) => req.ip || req.socket?.remoteAddress || 'unknown';

export const loginRateLimit = rateLimit({
  keys: (req) => {
    const keys = [{ key: `login:ip:${ipKey(req)}`, max: 30, windowMs: 15 * 60_000 }];
    if (typeof req.body?.email === 'string' && req.body.email.trim()) {
      keys.push({ key: `login:account:${accountKey(req.body.email)}`, max: 8, windowMs: 15 * 60_000 });
    }
    return keys;
  }
});

/** Signed-in actions that check the current password (change password, delete account). Run after `protect`. */
export const passwordCheckRateLimit = rateLimit({
  keys: (req) => [
    { key: `password-check:ip:${ipKey(req)}`, max: 30, windowMs: 15 * 60_000 },
    { key: `password-check:user:${req.user?.id || 'unknown'}`, max: 8, windowMs: 15 * 60_000 },
  ],
  message: 'Too many password attempts. Try again in a few minutes.',
});

export const registrationRateLimit = rateLimit({
  keys: (req) => [
    { key: `register:ip:${ipKey(req)}`, max: 10, windowMs: 60 * 60_000 }
  ]
});

export const ownerApplicationRateLimit = rateLimit({
  keys: (req) => {
    const keys = [{ key: `owner-application:ip:${ipKey(req)}`, max: 5, windowMs: 60 * 60_000 }];
    if (typeof req.body?.email === 'string' && req.body.email.trim()) {
      keys.push({ key: `owner-application:account:${accountKey(req.body.email)}`, max: 3, windowMs: 60 * 60_000 });
    }
    return keys;
  }
});

export const emailVerificationRateLimit = rateLimit({
  keys: (req) => {
    const keys = [{ key: `email-verify:ip:${ipKey(req)}`, max: 30, windowMs: 15 * 60_000 }];
    if (typeof req.body?.email === 'string' && req.body.email.trim()) {
      keys.push({ key: `email-verify:account:${accountKey(req.body.email)}`, max: 10, windowMs: 15 * 60_000 });
    }
    return keys;
  },
  message: 'Too many verification attempts. Try again later.'
});

/** Forgot password: asking for codes (per IP and per email). */
export const passwordResetRequestRateLimit = rateLimit({
  keys: (req) => {
    const keys = [{ key: `password-reset-request:ip:${ipKey(req)}`, max: 10, windowMs: 60 * 60_000 }];
    if (typeof req.body?.email === 'string' && req.body.email.trim()) {
      keys.push({ key: `password-reset-request:account:${accountKey(req.body.email)}`, max: 5, windowMs: 60 * 60_000 });
    }
    return keys;
  },
  message: 'Too many code requests. Try again later.'
});

/** Forgot password: entering codes (each code also allows only 5 tries). */
export const passwordResetRateLimit = rateLimit({
  keys: (req) => {
    const keys = [{ key: `password-reset:ip:${ipKey(req)}`, max: 30, windowMs: 15 * 60_000 }];
    if (typeof req.body?.email === 'string' && req.body.email.trim()) {
      keys.push({ key: `password-reset:account:${accountKey(req.body.email)}`, max: 10, windowMs: 15 * 60_000 });
    }
    return keys;
  },
  message: 'Too many attempts. Try again later.'
});

export const emailVerificationResendRateLimit = rateLimit({
  keys: (req) => {
    const keys = [{ key: `email-resend:ip:${ipKey(req)}`, max: 10, windowMs: 60 * 60_000 }];
    if (typeof req.body?.email === 'string' && req.body.email.trim()) {
      keys.push({ key: `email-resend:account:${accountKey(req.body.email)}`, max: 3, windowMs: 60 * 60_000 });
    }
    return keys;
  },
  message: 'Too many code requests. Try again later.'
});

const phoneKey = (req) => hashKey(`phone:${String(req.body?.phone || '').replace(/\D/g, '').slice(-10)}`);

/** Asking for a phone sign-in code: few per number (each one is an SMS) and per IP. */
export const phoneCodeRequestRateLimit = rateLimit({
  keys: (req) => [
    { key: `phone-code:ip:${ipKey(req)}`, max: 10, windowMs: 60 * 60_000 },
    { key: `phone-code:number:${phoneKey(req)}`, max: 5, windowMs: 60 * 60_000 },
  ],
  message: 'Too many code requests. Try again later.',
});

/** Checking a phone code or finishing sign-up, against guessing. */
export const phoneCodeVerifyRateLimit = rateLimit({
  keys: (req) => {
    const keys = [{ key: `phone-verify:ip:${ipKey(req)}`, max: 30, windowMs: 15 * 60_000 }];
    if (req.body?.phone) keys.push({ key: `phone-verify:number:${phoneKey(req)}`, max: 10, windowMs: 15 * 60_000 });
    return keys;
  },
  message: 'Too many attempts. Try again in a few minutes.',
});
