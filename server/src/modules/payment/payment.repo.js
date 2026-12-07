import crypto from 'node:crypto';
import prisma from '../../core/config/db.js';
import {
  lockCapacityForBooking,
  lockCapacityForBookingGroup,
  recalculateCapacitySlotStatuses,
  withCapacityTransaction
} from '../booking/capacity-window.repo.js';
import { enqueueBookingEmail } from '../../core/services/booking-email.helpers.js';
import { httpError } from '../../core/utils/http-error.js';

const lockPayment = async (tx, razorpayOrderId) => {
  const rows = await tx.$queryRaw`
    SELECT * FROM "Payment" WHERE "razorpayOrderId" = ${razorpayOrderId} FOR UPDATE
  `;
  return rows[0] || null;
};
/**
 * Queues the refund of an online payment: `percent` of what was paid (100 unless a player cancelled
 * late). Nothing is queued when that comes to nothing. A payment is refunded at most once.
 */
export const enqueueRefundForPayment = async (tx, payment, failureReason, percent = 100) => {
  if (!payment || payment.provider !== 'RAZORPAY' || !payment.razorpayPaymentId) return null;
  const amountPaise = Math.round(Number(payment.amount) * Math.min(100, Math.max(0, percent)));
  if (amountPaise <= 0) return null;
  return await tx.refund.upsert({
    where: { paymentId: payment.id },
    create: {
      paymentId: payment.id,
      idempotencyKey: crypto.randomUUID(),
      amountPaise,
      currency: payment.currency || 'INR',
      failureReason
    },
    update: {}
  });
};

const setProviderPaymentSuccess = async (tx, payment, booking, razorpayPaymentId, razorpaySignature, now) => {
  const savedPayment = await tx.payment.update({
    where: { id: payment.id },
    data: {
      razorpayPaymentId,
      razorpaySignature,
      status: 'SUCCESS',
      failureReason: null
    }
  });

  if (booking.bookingStatus === 'PENDING' && (!booking.expiresAt || booking.expiresAt > now)) {
    const confirmed = await tx.booking.update({
      where: { id: booking.id },
      data: {
        bookingStatus: 'CONFIRMED',
        paymentStatus: 'SUCCESS',
        paymentTxId: razorpayPaymentId
      },
      include: { turf: true, court: true, slot: true }
    });
    await enqueueBookingEmail(tx, { eventKey: `payment-succeeded:${payment.id}`, type: 'PAYMENT_SUCCEEDED', bookings: [confirmed], user: booking.user, amount: payment.amount, bookingConfirmed: true });
    await enqueueBookingEmail(tx, { eventKey: `booking-confirmed:${booking.id}`, type: 'BOOKING_CONFIRMED', bookings: [confirmed], user: booking.user });
    return { payment: savedPayment, booking: confirmed, refund: null };
  }

  if (booking.bookingStatus === 'CONFIRMED') {
    const confirmedBooking = await tx.booking.update({
      where: { id: booking.id },
      data: { paymentStatus: 'SUCCESS', paymentTxId: razorpayPaymentId },
      include: { turf: true, court: true, slot: true }
    });
    await enqueueBookingEmail(tx, { eventKey: `payment-succeeded:${payment.id}`, type: 'PAYMENT_SUCCEEDED', bookings: [confirmedBooking], user: booking.user, amount: payment.amount, bookingConfirmed: true });
    return { payment: savedPayment, booking: confirmedBooking, refund: null };
  }

  if (booking.bookingStatus === 'PENDING') {
    await tx.booking.update({
      where: { id: booking.id },
      data: { bookingStatus: 'CANCELLED', paymentStatus: 'SUCCESS', paymentTxId: razorpayPaymentId }
    });
  } else {
    await tx.booking.update({
      where: { id: booking.id },
      data: { paymentStatus: 'SUCCESS', paymentTxId: razorpayPaymentId }
    });
  }

  const refund = await enqueueRefundForPayment(tx, { ...payment, razorpayPaymentId }, 'Payment succeeded after booking capacity was released');
  const cancelledBooking = await tx.booking.findUnique({
    where: { id: booking.id },
    include: { turf: true, court: true, slot: true }
  });
  await enqueueBookingEmail(tx, { eventKey: `payment-succeeded:${payment.id}`, type: 'PAYMENT_SUCCEEDED', bookings: [cancelledBooking], user: booking.user, amount: payment.amount, bookingConfirmed: false });
  await enqueueBookingEmail(tx, { eventKey: `booking-cancelled:${booking.id}`, type: 'BOOKING_CANCELLED', bookings: [cancelledBooking], user: booking.user, reason: 'The booking hold expired before payment was confirmed.' });
  return { payment: savedPayment, booking: cancelledBooking, refund };
};

export const createPayment = async (data) => {
  return await withCapacityTransaction(async (tx) => {
    // Persist the provider order even if the hold expires while the external order call is in flight.
    // A later captured callback must still resolve to this booking so it can be refunded.
    if (data.bookingGroupId) await lockCapacityForBookingGroup(tx, data.bookingGroupId);
    else await lockCapacityForBooking(tx, data.bookingId);
    return await tx.payment.create({ data });
  });
};

export const findPaymentByBookingAndOrder = async (bookingId, razorpayOrderId) => {
  return await prisma.payment.findFirst({
    where: { bookingId, razorpayOrderId },
    include: {
      booking: { include: { turf: true, court: true, slot: true } },
      refund: true
    }
  });
};

export const findPaymentByProviderPaymentId = async (razorpayPaymentId) => {
  return await prisma.payment.findFirst({
    where: { razorpayPaymentId },
    include: { booking: true, refund: true }
  });
};

export const findPaymentByOrderId = async (razorpayOrderId) => {
  return await prisma.payment.findUnique({
    where: { razorpayOrderId },
    include: { booking: true, bookingGroup: { include: { bookings: true } }, refund: true }
  });
};

export const findPaymentByGroupAndOrder = async (bookingGroupId, razorpayOrderId) => {
  return await prisma.payment.findFirst({
    where: { bookingGroupId, razorpayOrderId },
    include: { bookingGroup: { include: { bookings: { include: { court: true, slot: true } }, turf: true } }, refund: true }
  });
};

const markBookingGroupPaymentSuccess = async ({ bookingGroupId, razorpayOrderId, razorpayPaymentId, razorpaySignature = null }) => {
  return await withCapacityTransaction(async (tx) => {
    const paymentReference = await tx.payment.findUnique({
      where: { razorpayOrderId },
      select: { bookingGroupId: true }
    });
    if (!paymentReference || paymentReference.bookingGroupId !== bookingGroupId) throw httpError(404, 'Payment order not found');

    const { group: lockedGroup, bookings: lockedBookings, capacities } = await lockCapacityForBookingGroup(tx, bookingGroupId);
    const paymentRows = await tx.$queryRaw`
      SELECT * FROM "Payment" WHERE "razorpayOrderId" = ${razorpayOrderId} FOR UPDATE
    `;
    const payment = paymentRows[0];
    if (!payment) throw httpError(404, 'Payment order not found');

    const group = await tx.bookingGroup.findUnique({
      where: { id: bookingGroupId },
      include: { user: { select: { name: true, email: true } }, bookings: { include: { turf: true, court: true, slot: true } } }
    });
    if (payment.status === 'SUCCESS') {
      if (payment.razorpayPaymentId !== razorpayPaymentId) throw httpError(409, 'Payment already recorded with a different payment ID');
      return {
        payment,
        bookingGroup: await tx.bookingGroup.findUnique({
          where: { id: bookingGroupId },
          include: { bookings: { include: { turf: true, court: true, slot: true } } }
        }),
        refund: await tx.refund.findUnique({ where: { paymentId: payment.id } })
      };
    }

    const now = new Date();
    const isHeldAndPending = lockedGroup.bookingStatus === 'PENDING'
      && lockedGroup.expiresAt > now
      && lockedBookings.every((booking) => booking.bookingStatus === 'PENDING' && booking.expiresAt > now);
    const savedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: { razorpayPaymentId, razorpaySignature, status: 'SUCCESS', failureReason: null }
    });

    if (lockedGroup.bookingStatus === 'CONFIRMED') {
      await enqueueBookingEmail(tx, { eventKey: `payment-succeeded:${payment.id}`, type: 'PAYMENT_SUCCEEDED', bookings: group.bookings, user: group.user, amount: payment.amount, bookingConfirmed: true });
      return {
        payment: savedPayment,
        bookingGroup: await tx.bookingGroup.findUnique({
          where: { id: bookingGroupId },
          include: { bookings: { include: { turf: true, court: true, slot: true } } }
        }),
        refund: null
      };
    }

    if (isHeldAndPending) {
      await tx.bookingGroup.update({
        where: { id: bookingGroupId },
        data: { bookingStatus: 'CONFIRMED', paymentStatus: 'SUCCESS' }
      });
      await tx.booking.updateMany({
        where: { bookingGroupId },
        data: { bookingStatus: 'CONFIRMED', paymentStatus: 'SUCCESS', paymentTxId: razorpayPaymentId }
      });
      for (const { capacityWindow } of capacities) await recalculateCapacitySlotStatuses(tx, capacityWindow.id, now);
      const confirmedGroup = await tx.bookingGroup.findUnique({ where: { id: bookingGroupId }, include: { user: { select: { name: true, email: true } }, bookings: { include: { turf: true, court: true, slot: true } } } });
      await enqueueBookingEmail(tx, { eventKey: `payment-succeeded:${payment.id}`, type: 'PAYMENT_SUCCEEDED', bookings: confirmedGroup.bookings, user: confirmedGroup.user, amount: payment.amount, bookingConfirmed: true });
      await enqueueBookingEmail(tx, { eventKey: `booking-group-confirmed:${bookingGroupId}`, type: 'BOOKING_CONFIRMED', bookings: confirmedGroup.bookings, user: confirmedGroup.user, amount: confirmedGroup.totalAmount });
      return {
        payment: savedPayment,
        bookingGroup: confirmedGroup,
        refund: null
      };
    }

    await tx.bookingGroup.update({
      where: { id: bookingGroupId },
      data: { bookingStatus: 'CANCELLED', paymentStatus: 'SUCCESS' }
    });
    await tx.booking.updateMany({
      where: { bookingGroupId },
      data: { bookingStatus: 'CANCELLED', paymentStatus: 'SUCCESS', paymentTxId: razorpayPaymentId }
    });
    const refund = await enqueueRefundForPayment(tx, { ...payment, razorpayPaymentId }, 'Payment succeeded after one or more booking holds expired or were cancelled');
    for (const { capacityWindow } of capacities) await recalculateCapacitySlotStatuses(tx, capacityWindow.id, now);
    const cancelledGroup = await tx.bookingGroup.findUnique({ where: { id: bookingGroupId }, include: { user: { select: { name: true, email: true } }, bookings: { include: { turf: true, court: true, slot: true } } } });
    await enqueueBookingEmail(tx, { eventKey: `payment-succeeded:${payment.id}`, type: 'PAYMENT_SUCCEEDED', bookings: cancelledGroup.bookings, user: cancelledGroup.user, amount: payment.amount, bookingConfirmed: false });
    await enqueueBookingEmail(tx, { eventKey: `booking-group-cancelled:${bookingGroupId}`, type: 'BOOKING_CANCELLED', bookings: cancelledGroup.bookings, user: cancelledGroup.user, amount: cancelledGroup.totalAmount, reason: 'The booking hold expired before payment was confirmed.' });
    return {
      payment: savedPayment,
        bookingGroup: cancelledGroup,
      refund
    };
  });
};

export const markPaymentSuccess = async ({ bookingId, bookingGroupId, razorpayOrderId, razorpayPaymentId, razorpaySignature = null }) => {
  if (bookingGroupId) {
    return await markBookingGroupPaymentSuccess({ bookingGroupId, razorpayOrderId, razorpayPaymentId, razorpaySignature });
  }
  return await withCapacityTransaction(async (tx) => {
    const paymentReference = await tx.payment.findUnique({
      where: { razorpayOrderId },
      select: { bookingId: true }
    });
    if (!paymentReference || paymentReference.bookingId !== bookingId) throw httpError(404, 'Payment order not found');

    const { capacityWindow, booking: lockedBooking } = await lockCapacityForBooking(tx, bookingId);
    const payment = await lockPayment(tx, razorpayOrderId);
    if (!payment) throw httpError(404, 'Payment order not found');

    const existingBooking = await tx.booking.findUnique({ where: { id: bookingId }, include: { turf: true, court: true, slot: true, user: { select: { name: true, email: true } } } });
    const now = new Date();
    if (payment.status === 'SUCCESS') {
      if (payment.razorpayPaymentId !== razorpayPaymentId) throw httpError(409, 'Payment already recorded with a different payment ID');
      return {
        payment,
        booking: await tx.booking.findUnique({ where: { id: bookingId }, include: { turf: true, court: true, slot: true } }),
        refund: await tx.refund.findUnique({ where: { paymentId: payment.id } })
      };
    }

    if (lockedBooking.bookingStatus === 'PENDING' && lockedBooking.expiresAt && lockedBooking.expiresAt <= now) {
      await tx.booking.update({
        where: { id: bookingId },
        data: { bookingStatus: 'CANCELLED' }
      });
    }

    const result = await setProviderPaymentSuccess(tx, payment, existingBooking, razorpayPaymentId, razorpaySignature, now);
    await recalculateCapacitySlotStatuses(tx, capacityWindow.id, now);
    return result;
  });
};

export const markPaymentFailed = async ({ bookingId, razorpayOrderId, failureReason }) => {
  const reference = await prisma.payment.findUnique({ where: { razorpayOrderId }, select: { bookingGroupId: true } });
  if (reference?.bookingGroupId) {
    return await withCapacityTransaction(async (tx) => {
      const { group, capacities } = await lockCapacityForBookingGroup(tx, reference.bookingGroupId);
      const paymentRows = await tx.$queryRaw`
        SELECT * FROM "Payment" WHERE "razorpayOrderId" = ${razorpayOrderId} FOR UPDATE
      `;
      const payment = paymentRows[0];
      if (!payment) throw httpError(404, 'Payment order not found');
      if (payment.status === 'SUCCESS' || group.bookingStatus !== 'PENDING') {
        return { payment, bookingGroup: await tx.bookingGroup.findUnique({ where: { id: reference.bookingGroupId } }) };
      }
      const updatedPayment = await tx.payment.update({ where: { id: payment.id }, data: { status: 'FAILED', failureReason } });
      await tx.bookingGroup.update({ where: { id: reference.bookingGroupId }, data: { bookingStatus: 'CANCELLED', paymentStatus: 'FAILED' } });
      await tx.booking.updateMany({
        where: { bookingGroupId: reference.bookingGroupId },
        data: { bookingStatus: 'CANCELLED', paymentStatus: 'FAILED' }
      });
      const failedGroup = await tx.bookingGroup.findUnique({ where: { id: reference.bookingGroupId }, include: { user: { select: { name: true, email: true } }, bookings: { include: { turf: true, court: true, slot: true } } } });
      await enqueueBookingEmail(tx, { eventKey: `payment-failed:${payment.id}`, type: 'PAYMENT_FAILED', bookings: failedGroup.bookings, user: failedGroup.user, amount: payment.amount, reason: failureReason });
      await enqueueBookingEmail(tx, { eventKey: `booking-group-cancelled:${reference.bookingGroupId}`, type: 'BOOKING_CANCELLED', bookings: failedGroup.bookings, user: failedGroup.user, amount: failedGroup.totalAmount, reason: failureReason });
      for (const { capacityWindow } of capacities) await recalculateCapacitySlotStatuses(tx, capacityWindow.id);
      return { payment: updatedPayment, bookingGroup: await tx.bookingGroup.findUnique({ where: { id: reference.bookingGroupId } }) };
    });
  }
  return await withCapacityTransaction(async (tx) => {
    const paymentReference = await tx.payment.findUnique({ where: { razorpayOrderId }, select: { bookingId: true } });
    if (!paymentReference || paymentReference.bookingId !== bookingId) throw httpError(404, 'Payment order not found');
    const { capacityWindow, booking: lockedBooking } = await lockCapacityForBooking(tx, bookingId);
    const payment = await lockPayment(tx, razorpayOrderId);
    if (!payment) throw httpError(404, 'Payment order not found');
    if (payment.status === 'SUCCESS' || lockedBooking.bookingStatus !== 'PENDING') {
      return { payment, booking: await tx.booking.findUnique({ where: { id: bookingId } }) };
    }
    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: { status: 'FAILED', failureReason }
    });
    const booking = await tx.booking.update({
      where: { id: bookingId },
      data: { bookingStatus: 'CANCELLED', paymentStatus: 'FAILED' }
    });
    const bookingDetails = await tx.booking.findUnique({ where: { id: bookingId }, include: { turf: true, court: true, slot: true, user: { select: { name: true, email: true } } } });
    await enqueueBookingEmail(tx, { eventKey: `payment-failed:${payment.id}`, type: 'PAYMENT_FAILED', bookings: [bookingDetails], user: bookingDetails.user, amount: payment.amount, reason: failureReason });
    await enqueueBookingEmail(tx, { eventKey: `booking-cancelled:${bookingId}`, type: 'BOOKING_CANCELLED', bookings: [bookingDetails], user: bookingDetails.user, reason: failureReason });
    await recalculateCapacitySlotStatuses(tx, capacityWindow.id);
    return { payment: updatedPayment, booking };
  });
};
