import crypto from 'node:crypto';
import prisma from '../../core/config/db.js';
import * as bookingRepo from '../booking/booking.repo.js';
import * as paymentRepo from './payment.repo.js';
import * as refundRepo from './refund.repo.js';
import { isValidPhone, normalizePhone } from '../../core/utils/phone.js';
import { getPlatformSetting } from '../../core/config/platform-settings.js';
import { normalizeOfferCode } from '../offer/offer.engine.js';
import { splitPayment } from '../offer/offer.rules.js';

/** Prefill Razorpay with the account phone only when it is a valid 10-digit number; older accounts may hold malformed ones. */
const prefillContact = (phone) => (phone && isValidPhone(phone) ? normalizePhone(phone) : '');

const RAZORPAY_ORDERS_URL = 'https://api.razorpay.com/v1/orders';
const RAZORPAY_PAYMENTS_URL = 'https://api.razorpay.com/v1/payments';
const RAZORPAY_CUSTOMERS_URL = 'https://api.razorpay.com/v1/customers';

/** The platform's share of a payment, in percent: set by the super admin, else PLATFORM_COMMISSION_PERCENT (3). */
const getCommissionPercent = () => {
  const value = getPlatformSetting('platformCommissionPercent');
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    const err = new Error('The platform fee must be between 0 and 100 percent');
    err.status = 500;
    throw err;
  }
  return value;
};

const getPaymentMode = () => {
  const mode = process.env.PAYMENT_MODE || (process.env.NODE_ENV === 'development' ? 'MOCK' : 'RAZORPAY');
  if (mode !== 'RAZORPAY' && mode !== 'MOCK') {
    const err = new Error(`Unsupported payment mode: ${mode}`);
    err.status = 500;
    throw err;
  }

  if (mode === 'MOCK' && process.env.NODE_ENV === 'production') {
    const err = new Error('Mock payments cannot be enabled in production');
    err.status = 500;
    throw err;
  }

  return mode;
};

const toPaise = (amount) => Math.round(Number(amount) * 100);

const getRazorpayAuthHeader = () => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    const err = new Error('Razorpay credentials are not configured');
    err.status = 500;
    throw err;
  }
  return `Basic ${Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64')}`;
};

const fetchRazorpayPayment = async (paymentId) => {
  const response = await fetch(`${RAZORPAY_PAYMENTS_URL}/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: getRazorpayAuthHeader() },
    signal: AbortSignal.timeout(10_000)
  });
  const data = await response.json();
  if (!response.ok) {
    const err = new Error(data?.error?.description || 'Could not verify Razorpay payment status');
    err.status = response.status;
    throw err;
  }
  return data;
};

/** Razorpay allows 3–50 letters, digits and . ' / @ ( ) in a customer name. */
const razorpayCustomerName = (name) => {
  const clean = String(name || '').replace(/[^\p{L}\p{N} .'/@()]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 50);
  return clean.length >= 3 ? clean : undefined;
};

/**
 * The player's Razorpay customer (created once, then reused), so checkout can offer their
 * saved payment methods. Best effort: any failure returns null and checkout goes on without.
 * Saved cards also need the feature enabled on the Razorpay account.
 */
const ensureRazorpayCustomer = async (userId) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, email: true, phone: true, razorpayCustomerId: true } });
    if (!user) return null;
    if (user.razorpayCustomerId) return user.razorpayCustomerId;
    const contact = prefillContact(user.phone);
    const response = await fetch(RAZORPAY_CUSTOMERS_URL, {
      method: 'POST',
      headers: { Authorization: getRazorpayAuthHeader(), 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(8_000),
      body: JSON.stringify({
        name: razorpayCustomerName(user.name),
        email: user.email,
        ...(contact ? { contact: `+91${contact}` } : {}),
        // Returns the existing customer with the same details instead of an error.
        fail_existing: '0',
        notes: { userId }
      })
    });
    const data = await response.json();
    if (!response.ok || typeof data?.id !== 'string') return null;
    await prisma.user.update({ where: { id: userId }, data: { razorpayCustomerId: data.id } });
    return data.id;
  } catch {
    return null;
  }
};

const createRazorpayOrder = async ({ amount, currency, receipt, notes }) => {
  if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
    const err = new Error('Razorpay credentials are not configured');
    err.status = 500;
    throw err;
  }

  const response = await fetch(RAZORPAY_ORDERS_URL, {
    method: 'POST',
    headers: {
      Authorization: getRazorpayAuthHeader(),
      'Content-Type': 'application/json'
    },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      amount: toPaise(amount),
      currency,
      receipt,
      notes
    })
  });

  const data = await response.json();

  if (!response.ok) {
    const err = new Error(data?.error?.description || 'Could not create Razorpay order');
    err.status = response.status;
    throw err;
  }

  return data;
};

const verifySignature = ({ orderId, paymentId, signature }) => {
  const generatedSignature = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const actual = Buffer.from(String(signature || ''), 'hex');
  const expected = Buffer.from(generatedSignature, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
};

const assertRazorpayPaymentCapturedForOrder = async (paymentId, orderId, expectedAmountPaise) => {
  const providerPayment = await fetchRazorpayPayment(paymentId);
  if (providerPayment.order_id !== orderId || Number(providerPayment.amount) !== Number(expectedAmountPaise)) {
    const error = new Error('Razorpay payment does not match this order');
    error.status = 400;
    throw error;
  }
  if (providerPayment.status !== 'captured' || providerPayment.captured !== true) {
    const error = new Error(providerPayment.status === 'authorized'
      ? 'Payment is authorized but has not been captured yet'
      : 'Razorpay has not confirmed a captured payment');
    error.status = 409;
    throw error;
  }
  return providerPayment;
};

/** The offer a checkout got, for the apps (null when none). */
const offerSummary = (group) => (group.offerId ? {
  title: group.offerTitle, code: group.offerCode, discount: group.discountAmount, priceBefore: Number((group.totalAmount + group.discountAmount).toFixed(2)),
} : null);

const createBookingGroupOrder = async (user, payload) => {
  let bookingGroup;

  try {
    bookingGroup = await bookingRepo.createPendingBookingGroupTransaction(user.id, payload.turfId, payload.items, normalizeOfferCode(payload.code));
    const { platformFee, ownerShare } = splitPayment({
      paid: bookingGroup.totalAmount,
      discount: bookingGroup.discountAmount,
      fundedBy: bookingGroup.discountFundedBy,
      commissionPercent: getCommissionPercent(),
    });
    const offer = offerSummary(bookingGroup);

    if (getPaymentMode() === 'MOCK') {
      const mockOrderId = `mock_order_${crypto.randomUUID()}`;
      await paymentRepo.createPayment({
        bookingGroupId: bookingGroup.id,
        razorpayOrderId: mockOrderId,
        amount: bookingGroup.totalAmount,
        currency: 'INR',
        platformFee,
        ownerShare,
        provider: 'MOCK',
        status: 'PENDING'
      });
      const result = await paymentRepo.markPaymentSuccess({
        bookingGroupId: bookingGroup.id,
        razorpayOrderId: mockOrderId,
        razorpayPaymentId: `mock_payment_${crypto.randomUUID()}`,
        razorpaySignature: 'MOCK_PAYMENT_BYPASSED'
      });
      return {
        mockPayment: true,
        bookingGroupId: bookingGroup.id,
        orderId: mockOrderId,
        displayAmount: bookingGroup.totalAmount,
        offer,
        bookingGroup: result.bookingGroup
      };
    }

    const razorpayOrder = await createRazorpayOrder({
      amount: bookingGroup.totalAmount,
      currency: 'INR',
      receipt: bookingGroup.id,
      notes: {
        bookingGroupId: bookingGroup.id,
        userId: user.id,
        turfId: bookingGroup.turfId
      }
    });
    await paymentRepo.createPayment({
      bookingGroupId: bookingGroup.id,
      razorpayOrderId: razorpayOrder.id,
      amount: bookingGroup.totalAmount,
      currency: razorpayOrder.currency || 'INR',
      platformFee,
      ownerShare,
      status: 'PENDING'
    });

    const firstBooking = bookingGroup.bookings[0];
    return {
      key: process.env.RAZORPAY_KEY_ID,
      customerId: await ensureRazorpayCustomer(user.id),
      bookingGroupId: bookingGroup.id,
      orderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      displayAmount: bookingGroup.totalAmount,
      offer,
      name: 'TurfArena',
      description: `${firstBooking.turf.name} - ${bookingGroup.bookings.length} time slots`,
      prefill: {
        name: firstBooking.user?.name || '',
        email: firstBooking.user?.email || '',
        contact: prefillContact(firstBooking.user?.phone)
      },
      bookingGroup: {
        id: bookingGroup.id,
        bookings: bookingGroup.bookings,
        totalAmount: bookingGroup.totalAmount
      }
    };
  } catch (error) {
    if (bookingGroup?.id) await bookingRepo.cancelBookingGroup(bookingGroup.id, error.message, true);
    throw error;
  }
};

export const createOrder = async (user, payload) => {
  if (Array.isArray(payload.items)) return await createBookingGroupOrder(user, payload);
  let booking;

  try {
    booking = await bookingRepo.createPendingBookingTransaction(
      user.id,
      payload.turfId,
      payload.courtId,
      payload.slotId,
      payload.bookingType
    );

    const commissionPercent = getCommissionPercent();
    const platformFee = Number(((booking.totalAmount * commissionPercent) / 100).toFixed(2));
    const ownerShare = Number((booking.totalAmount - platformFee).toFixed(2));

    if (getPaymentMode() === 'MOCK') {
      const mockOrderId = `mock_order_${crypto.randomUUID()}`;
      const mockPaymentId = `mock_payment_${crypto.randomUUID()}`;

      await paymentRepo.createPayment({
        bookingId: booking.id,
        razorpayOrderId: mockOrderId,
        amount: booking.totalAmount,
        currency: 'INR',
        platformFee,
        ownerShare,
        provider: 'MOCK',
        status: 'PENDING'
      });

      const result = await paymentRepo.markPaymentSuccess({
        bookingId: booking.id,
        razorpayOrderId: mockOrderId,
        razorpayPaymentId: mockPaymentId,
        razorpaySignature: 'MOCK_PAYMENT_BYPASSED'
      });

      return {
        mockPayment: true,
        bookingId: booking.id,
        orderId: mockOrderId,
        displayAmount: booking.totalAmount,
        booking: result.booking
      };
    }

    const razorpayOrder = await createRazorpayOrder({
      amount: booking.totalAmount,
      currency: 'INR',
      receipt: booking.id,
      notes: {
        bookingId: booking.id,
        userId: user.id,
        turfId: booking.turfId,
        courtId: booking.courtId,
        slotId: booking.slotId
      }
    });

    await paymentRepo.createPayment({
      bookingId: booking.id,
      razorpayOrderId: razorpayOrder.id,
      amount: booking.totalAmount,
      currency: razorpayOrder.currency || 'INR',
      platformFee,
      ownerShare,
      status: 'PENDING'
    });

    return {
      key: process.env.RAZORPAY_KEY_ID,
      customerId: await ensureRazorpayCustomer(user.id),
      bookingId: booking.id,
      orderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      displayAmount: booking.totalAmount,
      name: 'TurfArena',
      description: `${booking.turf.name} - ${booking.court.name}`,
      prefill: {
        name: booking.user?.name || '',
        email: booking.user?.email || '',
        contact: prefillContact(booking.user?.phone)
      },
      booking: {
        id: booking.id,
        bookingCode: booking.bookingCode,
        turfName: booking.turf.name,
        courtName: booking.court.name,
        courtType: booking.court.type,
        slotStart: booking.slot.startTimeUTC,
        slotEnd: booking.slot.endTimeUTC,
        amount: booking.totalAmount,
        bookingType: booking.bookingType
      }
    };
  } catch (error) {
    if (booking?.id) {
      await bookingRepo.cancelPendingBooking(booking.id, error.message);
    }
    throw error;
  }
};

const assertBookingBelongsToUser = (booking, userId) => {
  if (!booking || booking.userId !== userId) {
    const err = new Error('Payment not found for this user');
    err.status = 404;
    throw err;
  }
};

export const verifyPayment = async (user, { bookingId, bookingGroupId, razorpay_order_id, razorpay_payment_id, razorpay_signature }) => {
  if (bookingGroupId) {
    const payment = await paymentRepo.findPaymentByGroupAndOrder(bookingGroupId, razorpay_order_id);
    if (!payment) {
      const err = new Error('Payment order not found');
      err.status = 404;
      throw err;
    }
    if (payment.bookingGroup.userId !== user.id) {
      const err = new Error('Payment not found for this user');
      err.status = 404;
      throw err;
    }
    if (payment.status === 'SUCCESS') {
      if (payment.razorpayPaymentId !== razorpay_payment_id) {
        const err = new Error('Payment already recorded with a different payment ID');
        err.status = 409;
        throw err;
      }
      return { payment, bookingGroup: payment.bookingGroup };
    }

    const isValid = verifySignature({ orderId: razorpay_order_id, paymentId: razorpay_payment_id, signature: razorpay_signature });
    if (!isValid) {
      const err = new Error('Payment verification failed');
      err.status = 400;
      throw err;
    }
    await assertRazorpayPaymentCapturedForOrder(razorpay_payment_id, razorpay_order_id, toPaise(payment.amount));
    return await paymentRepo.markPaymentSuccess({
      bookingGroupId,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature
    });
  }

  const payment = await paymentRepo.findPaymentByBookingAndOrder(bookingId, razorpay_order_id);

  if (!payment) {
    const err = new Error('Payment order not found');
    err.status = 404;
    throw err;
  }

  assertBookingBelongsToUser(payment.booking, user.id);

  if (payment.status === 'SUCCESS') {
    if (payment.razorpayPaymentId !== razorpay_payment_id) {
      const err = new Error('Payment already recorded with a different payment ID');
      err.status = 409;
      throw err;
    }
    return {
      payment,
      booking: payment.booking
    };
  }

  const isValid = verifySignature({
    orderId: razorpay_order_id,
    paymentId: razorpay_payment_id,
    signature: razorpay_signature
  });

  if (!isValid) {
    const err = new Error('Payment verification failed');
    err.status = 400;
    throw err;
  }

  await assertRazorpayPaymentCapturedForOrder(
    razorpay_payment_id,
    razorpay_order_id,
    toPaise(payment.amount)
  );

  return await paymentRepo.markPaymentSuccess({
    bookingId,
    razorpayOrderId: razorpay_order_id,
    razorpayPaymentId: razorpay_payment_id,
    razorpaySignature: razorpay_signature
  });
};

export const processRazorpayCapturedPayment = async ({ orderId, paymentId }) => {
  const payment = await paymentRepo.findPaymentByOrderId(orderId);
  if (!payment || (payment.razorpayPaymentId && payment.razorpayPaymentId !== paymentId)) return null;
  await assertRazorpayPaymentCapturedForOrder(paymentId, orderId, toPaise(payment.amount));
  return await paymentRepo.markPaymentSuccess({
    ...(payment.bookingGroupId ? { bookingGroupId: payment.bookingGroupId } : { bookingId: payment.bookingId }),
    razorpayOrderId: orderId,
    razorpayPaymentId: paymentId,
    razorpaySignature: null
  });
};

export const processRazorpayWebhook = async (event, entity) => {
  if (event === 'payment.captured') {
    if (entity?.status !== 'captured' || entity?.captured !== true || !entity?.order_id || !entity?.id) return null;
    const payment = await paymentRepo.findPaymentByOrderId(entity.order_id);
    if (!payment || payment.provider !== 'RAZORPAY') return null;
    if (Number(entity.amount) !== toPaise(payment.amount)) throw new Error('Razorpay webhook amount does not match payment order');
    if (payment.razorpayPaymentId && payment.razorpayPaymentId !== entity.id) {
      throw new Error('Razorpay order already has a different payment ID');
    }
    return await paymentRepo.markPaymentSuccess({
      ...(payment.bookingGroupId ? { bookingGroupId: payment.bookingGroupId } : { bookingId: payment.bookingId }),
      razorpayOrderId: payment.razorpayOrderId,
      razorpayPaymentId: entity.id
    });
  }

  if (event === 'payment.failed') {
    if (!entity?.order_id || !entity?.id) return null;
    const payment = await paymentRepo.findPaymentByOrderId(entity.order_id);
    if (!payment || payment.provider !== 'RAZORPAY') return null;
    return await paymentRepo.markPaymentFailed({
      bookingId: payment.bookingId,
      razorpayOrderId: payment.razorpayOrderId,
      failureReason: entity.error_description || 'Razorpay reported payment failure'
    });
  }

  if (event === 'refund.processed' || event === 'refund.failed') {
    if (!entity?.payment_id || !entity?.id) return null;
    return await refundRepo.updateRefundFromProvider({
      providerRefundId: entity.id,
      providerPaymentId: entity.payment_id,
      status: event === 'refund.processed' ? 'PROCESSED' : 'FAILED',
      failureReason: entity.error_description || (event === 'refund.failed' ? 'Razorpay reported refund failure' : null),
      providerCreatedAt: entity.created_at ? new Date(Number(entity.created_at) * 1000) : null
    });
  }
  return null;
};

export const cancelPendingPayment = async (user, { bookingId, bookingGroupId, reason }) => {
  if (bookingGroupId) {
    const group = await bookingRepo.findBookingGroupById(bookingGroupId);
    if (!group || group.userId !== user.id) {
      const err = new Error('Booking group not found for this user');
      err.status = 404;
      throw err;
    }
    return await bookingRepo.cancelBookingGroup(group.id, reason || 'Payment was cancelled', true);
  }
  const booking = await bookingRepo.findBookingById(bookingId);
  assertBookingBelongsToUser(booking, user.id);

  return await bookingRepo.cancelPendingBooking(bookingId, reason || 'Payment was cancelled');
};
