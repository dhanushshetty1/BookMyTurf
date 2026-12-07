import prisma from '../config/db.js';
import { bookingPushes } from './push-messages.js';

const PROCESSING_LEASE_MS = 60_000;
const MAX_ATTEMPTS = 6;
/** A phone the app has not reported for this long is forgotten. */
const STALE_TOKEN_MS = 120 * 24 * 60 * 60_000;

/** Queue the pushes for a booking event, in the transaction that made the change. */
export const enqueueBookingPushes = async (tx, { eventKey, ...event }) => {
  for (const push of bookingPushes(event)) {
    await tx.pushOutbox.upsert({
      where: { eventKey: `${eventKey}:push:${push.audience}` },
      create: { eventKey: `${eventKey}:push:${push.audience}`, userId: push.userId, title: push.title, body: push.body, data: push.data },
      update: {},
    });
  }
};

/** The phone reports its push token after launch and sign-in; a token moves to whoever signed in last. */
export const savePushToken = async (userId, token, platform) => prisma.pushToken.upsert({
  where: { token },
  create: { userId, token, platform },
  update: { userId, platform, updatedAt: new Date() },
});

export const removePushToken = async (token) => prisma.pushToken.deleteMany({ where: { token } });

/**
 * The phones to send to: the account must be active, and a phone must have reported its token
 * after the account's sessions last ended (password change, signed out everywhere), so signed
 * out phones stay quiet. Those other phones are forgotten.
 */
export const deliverableTokens = async (userId) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { isActive: true, deletedAt: true, sessionEndedAt: true, pushTokens: { select: { token: true, updatedAt: true } } } });
  if (!user) return [];
  const live = user.isActive && !user.deletedAt;
  const ok = user.pushTokens.filter((t) => live && (!user.sessionEndedAt || t.updatedAt >= user.sessionEndedAt));
  const stale = user.pushTokens.filter((t) => !ok.includes(t)).map((t) => t.token);
  if (stale.length) await prisma.pushToken.deleteMany({ where: { token: { in: stale } } });
  return ok.map((t) => t.token);
};

export const forgetPushTokens = async (tokens) => {
  if (tokens.length) await prisma.pushToken.deleteMany({ where: { token: { in: tokens } } });
};

export const forgetStalePushTokens = async (now = new Date()) => prisma.pushToken.deleteMany({
  where: { updatedAt: { lt: new Date(now.getTime() - STALE_TOKEN_MS) } },
});

export const claimPushNotifications = async (limit = 20, now = new Date()) => prisma.$transaction(async (tx) => {
  const staleBefore = new Date(now.getTime() - PROCESSING_LEASE_MS);
  const rows = await tx.$queryRaw`
    SELECT id FROM "PushOutbox"
    WHERE (status = 'PENDING' AND "nextAttemptAt" <= ${now})
       OR (status = 'PROCESSING' AND "processingStartedAt" < ${staleBefore})
    ORDER BY "nextAttemptAt", id
    FOR UPDATE SKIP LOCKED
    LIMIT ${limit}
  `;
  if (!rows.length) return [];
  const ids = rows.map(({ id }) => id);
  await tx.pushOutbox.updateMany({
    where: { id: { in: ids } },
    data: { status: 'PROCESSING', processingStartedAt: now, attempts: { increment: 1 } },
  });
  return await tx.pushOutbox.findMany({ where: { id: { in: ids } }, orderBy: { createdAt: 'asc' } });
});

export const markPushSent = async (id, deviceCount) => prisma.pushOutbox.updateMany({
  where: { id, status: { not: 'SENT' } },
  data: { status: 'SENT', sentAt: new Date(), deviceCount, processingStartedAt: null, lastError: null },
});

export const deferPush = async (notification, error) => {
  const terminal = notification.attempts >= MAX_ATTEMPTS;
  const delay = Math.min(30 * 60_000, 5_000 * (2 ** Math.max(0, notification.attempts - 1)));
  return prisma.pushOutbox.updateMany({
    where: { id: notification.id, status: { not: 'SENT' } },
    data: {
      status: terminal ? 'FAILED' : 'PENDING',
      nextAttemptAt: new Date(Date.now() + delay),
      processingStartedAt: null,
      lastError: String(error?.message || 'Push delivery failed').slice(0, 1000),
    },
  });
};
