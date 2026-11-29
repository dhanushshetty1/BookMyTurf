import prisma from '../../core/config/db.js';
import { enqueueBookingEmail } from '../../core/services/booking-email.helpers.js';

const PROCESSING_LEASE_MS = 60_000;

export const claimRefundJobs = async (limit = 10, now = new Date()) => {
  return await prisma.$transaction(async (tx) => {
    const staleBefore = new Date(now.getTime() - PROCESSING_LEASE_MS);
    const rows = await tx.$queryRaw`
      SELECT id FROM "Refund"
      WHERE "nextAttemptAt" <= ${now}
        AND (
          -- Provider-confirmed failures are reconciliation work and should be
          -- revisited after nextAttemptAt instead of becoming terminal here.
          "status" IN ('PENDING', 'FAILED', 'RECONCILIATION_REQUIRED')
          OR ("status" = 'PROCESSING' AND "processingStartedAt" < ${staleBefore})
        )
      ORDER BY "nextAttemptAt", id
      FOR UPDATE SKIP LOCKED
      LIMIT ${limit}
    `;
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    await tx.refund.updateMany({
      where: { id: { in: ids } },
      data: { status: 'PROCESSING', processingStartedAt: now, attemptCount: { increment: 1 } }
    });
    return await tx.refund.findMany({ where: { id: { in: ids } }, include: { payment: true } });
  });
};

export const updateRefundJob = async (refundId, data) => {
  return await prisma.$transaction(async (tx) => {
    const existing = await tx.refund.findUnique({
      where: { id: refundId },
      include: { payment: { include: { booking: { include: { user: { select: { name: true, email: true } }, turf: true, court: true, slot: true } }, bookingGroup: { include: { user: { select: { name: true, email: true } }, bookings: { include: { turf: true, court: true, slot: true } } } } } } }
    });
    if (!existing) return null;
    if (existing.status === 'PROCESSED' && data.status !== 'PROCESSED') return existing;
    const refund = await tx.refund.update({ where: { id: refundId }, data: { ...data, processingStartedAt: null } });
    const transitioned = existing.status !== refund.status;
    const bookingGroup = existing.payment.bookingGroup;
    const bookings = bookingGroup?.bookings || (existing.payment.booking ? [existing.payment.booking] : []);
    const user = bookingGroup?.user || existing.payment.booking?.user;
    const type = refund.status === 'PROCESSED' ? 'REFUND_PROCESSED' : refund.status === 'FAILED' ? 'REFUND_FAILED' : null;
    if (transitioned && type) await enqueueBookingEmail(tx, {
      eventKey: `refund-${refund.status.toLowerCase()}:${refund.id}`,
      type, bookings, user, amount: refund.amountPaise / 100, reason: refund.failureReason
    });
    return refund;
  });
};

export const findRefundByProviderId = async (providerRefundId) => prisma.refund.findUnique({
  where: { providerRefundId }
});

export const updateRefundFromProvider = async ({ providerRefundId, providerPaymentId, status, failureReason = null, providerCreatedAt = null }) => {
  const payment = await prisma.payment.findFirst({ where: { razorpayPaymentId: providerPaymentId }, select: { id: true } });
  if (!payment) return null;

  const refund = await prisma.refund.findUnique({ where: { paymentId: payment.id } });
  if (!refund) return null;

  return await updateRefundJob(refund.id, {
      ...(providerRefundId ? { providerRefundId } : {}),
      status,
      failureReason,
      providerCreatedAt,
      processedAt: status === 'PROCESSED' ? new Date() : null,
      nextAttemptAt: status === 'PENDING'
        ? new Date(Date.now() + 60_000)
        : status === 'FAILED'
          ? new Date(Date.now() + 60 * 60_000)
          : new Date(),
      processingStartedAt: null
  });
};
