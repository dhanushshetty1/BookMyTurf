import prisma from '../config/db.js';

const PROCESSING_LEASE_MS = 60_000;
const MAX_ATTEMPTS = 8;

export const enqueueEmailNotification = async (tx, { eventKey, recipient, type, payload }) => {
  if (!recipient) return null;
  return await tx.emailOutbox.upsert({
    where: { eventKey },
    create: { eventKey, recipient, type, payload },
    update: {}
  });
};

export const claimEmailNotifications = async (limit = 10, now = new Date()) => prisma.$transaction(async (tx) => {
  const staleBefore = new Date(now.getTime() - PROCESSING_LEASE_MS);
  const rows = await tx.$queryRaw`
    SELECT id FROM "EmailOutbox"
    WHERE (status = 'PENDING' AND "nextAttemptAt" <= ${now})
       OR (status = 'PROCESSING' AND "processingStartedAt" < ${staleBefore})
    ORDER BY "nextAttemptAt", id
    FOR UPDATE SKIP LOCKED
    LIMIT ${limit}
  `;
  if (!rows.length) return [];
  const ids = rows.map(({ id }) => id);
  await tx.emailOutbox.updateMany({
    where: { id: { in: ids } },
    data: { status: 'PROCESSING', processingStartedAt: now, attempts: { increment: 1 } }
  });
  return await tx.emailOutbox.findMany({ where: { id: { in: ids } }, orderBy: { createdAt: 'asc' } });
});

export const markEmailNotificationSent = async (id, providerEmailId) => txUpdate(id, {
  status: 'SENT', sentAt: new Date(), providerEmailId,
  processingStartedAt: null, payload: {}, lastError: null
});

export const deferEmailNotification = async (notification, error) => {
  const terminal = notification.attempts >= MAX_ATTEMPTS;
  const delay = Math.min(60 * 60_000, 5_000 * (2 ** Math.max(0, notification.attempts - 1)));
  return await txUpdate(notification.id, {
    status: terminal ? 'FAILED' : 'PENDING',
    nextAttemptAt: new Date(Date.now() + delay),
    processingStartedAt: null,
    lastError: String(error?.message || 'Resend delivery failed').slice(0, 1000)
  });
};

const txUpdate = async (id, data) => prisma.emailOutbox.updateMany({
  where: { id, status: { not: 'SENT' } },
  data
});
