import { bookingWindowMessage, withinBookingWindow } from '../../core/utils/booking-window.js';
import { getPlatformSetting } from '../../core/config/platform-settings.js';
import prisma from '../../core/config/db.js';
import { randomInt } from 'node:crypto';
import {
  lockCapacityForBooking,
  lockCapacityForBookingGroup,
  lockCapacityForSlot,
  lockCapacityWindow,
  recalculateCapacitySlotStatuses,
  sumActiveUnits,
  updateCapacitySlotStatuses,
  withCapacityTransaction
} from './capacity-window.repo.js';
import { enqueueRefundForPayment } from '../payment/payment.repo.js';
import { enqueueBookingEmail } from '../../core/services/booking-email.helpers.js';
import { httpError } from '../../core/utils/http-error.js';
import { compareCourtNames } from '../turf/court-set.utils.js';
import { applyOfferInTransaction } from '../offer/offer.engine.js';
import { splitDiscount } from '../offer/offer.rules.js';
import { getRefundSteps, refundPercentFor } from '../payment/refund-policy.js';
// Entry pass shown at the venue: 6 digits (100000–999999), easy to read out.
// crypto.randomInt keeps it unpredictable; uniqueness is checked below.
const generateBookingCode = () => String(randomInt(100_000, 1_000_000));

const generateUniqueBookingCode = async (tx) => {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const bookingCode = generateBookingCode();
    // Codes repeat only within one booking group, so any existing row means "taken".
    const existing = await tx.booking.findFirst({ where: { bookingCode }, select: { id: true } });
    if (!existing) return bookingCode;
  }

  throw new Error('Could not generate a booking verification code');
};

const getBookingUnits = (bookingType) => bookingType === 'HALF' ? 1 : 2;
const unavailableError = () => {
  const error = new Error('Slot is no longer available');
  error.status = 409;
  return error;
};
const closedResourceError = () => Object.assign(new Error('This turf or court is currently closed for booking'), { status: 409 });
const getHoldDurationMs = () => {
  const configuredMinutes = Number(process.env.BOOKING_HOLD_DURATION_MINUTES || 5);
  const minutes = Number.isFinite(configuredMinutes) && configuredMinutes > 0 ? configuredMinutes : 5;
  return minutes * 60 * 1000;
};

const assertBookingUserActive = async (tx, userId) => {
  if (!userId) throw Object.assign(new Error('A signed-in account is required to create a booking'), { status: 401 });
  const rows = await tx.$queryRaw`SELECT "isActive", "deletedAt" FROM "User" WHERE id = ${userId} FOR UPDATE`;
  if (!rows.length || !rows[0].isActive || rows[0].deletedAt) {
    throw Object.assign(new Error('This account is inactive and cannot create bookings'), { status: 403 });
  }
};

const IST_OFFSET_MINUTES = 330;
const getIstDayOfWeek = (date) => new Date(date.getTime() + IST_OFFSET_MINUTES * 60_000).getUTCDay();

export const assertAndApplySlotCapacity = async (tx, capacity, bookingType, now = new Date()) => {
  if (bookingType === 'HALF' && !capacity.court.allowHalfCourtBooking) {
    throw httpError(400, 'Half-court booking is not available for this court');
  }
  if (capacity.slots.some((slot) => slot.status === 'BLOCKED')) {
    throw unavailableError();
  }

  const existingUnits = await sumActiveUnits(tx, capacity.capacityWindow.id, now);
  const requestedUnits = getBookingUnits(bookingType);
  if (existingUnits + requestedUnits > 2) {
    throw unavailableError();
  }

  await updateCapacitySlotStatuses(tx, capacity.capacityWindow.id, existingUnits + requestedUnits);
  return { courtUnits: requestedUnits, bookingType };
};

export const calculateBookingAmount = (court, slot, bookingType) => {
  const startTime = new Date(slot.startTimeUTC);
  const endTime = new Date(slot.endTimeUTC);
  const durationMinutes = (endTime.getTime() - startTime.getTime()) / 60_000;
  if (!Number.isFinite(durationMinutes) || durationMinutes <= 0) {
    throw httpError(400, 'Slot has an invalid duration');
  }

  const isWeekend = [0, 6].includes(getIstDayOfWeek(startTime));
  const storedSlotHourlyRate = Number(slot.price);
  const courtHourlyRate = isWeekend
    ? (court.weekendPricePerHour || court.pricePerHour)
    : court.pricePerHour;
  const fullCourtHourlyRate = Number.isFinite(storedSlotHourlyRate) && storedSlotHourlyRate > 0
    ? storedSlotHourlyRate
    : courtHourlyRate;
  let hourlyRate = fullCourtHourlyRate;

  if (bookingType === 'HALF') {
    const configuredHalfCourtRate = isWeekend
      ? (court.halfCourtWeekendPricePerHour || court.halfCourtPricePerHour)
      : court.halfCourtPricePerHour;
    hourlyRate = configuredHalfCourtRate || Math.ceil(fullCourtHourlyRate / 2);
  }

  return Number((hourlyRate * durationMinutes / 60).toFixed(2));
};

const validateBookingSelection = (capacity, turfId, courtId) => {
  if (capacity.court.turfId !== turfId || capacity.selectedSlot.courtId !== courtId) {
    throw httpError(400, 'Invalid booking selection');
  }
};

const assertTurfOwnership = async (tx, turfId, ownerId) => {
  if (!ownerId) return;
  const turf = await tx.turf.findFirst({ where: { id: turfId, ownerId }, select: { id: true } });
  if (!turf) {
    const error = new Error('You are not allowed to manage bookings for this turf');
    error.status = 403;
    throw error;
  }
};

export const createPendingBookingTransaction = async (userId, turfId, courtId, slotId, bookingType = 'FULL') => {
  return await withCapacityTransaction(async (tx) => {
    await assertBookingUserActive(tx, userId);
    const now = new Date();
    const capacity = await lockCapacityForSlot(tx, slotId);
    validateBookingSelection(capacity, turfId, courtId);
    if (capacity.selectedSlot.startTimeUTC <= now) {
      throw httpError(409, 'Cannot book slots that have already started');
    }
    if (!withinBookingWindow(capacity.selectedSlot.startTimeUTC, now)) throw httpError(409, bookingWindowMessage());

    const selectedCourt = await tx.court.findUnique({
      where: { id: courtId },
      include: { turf: true }
    });

    if (!selectedCourt) {
      throw httpError(400, 'Invalid booking selection');
    }
    if (selectedCourt.status !== 'ACTIVE' || selectedCourt.turf.status !== 'ACTIVE') throw closedResourceError();

    const units = await assertAndApplySlotCapacity(tx, capacity, bookingType, now);
    const bookingCode = await generateUniqueBookingCode(tx);
    const calculatedAmount = calculateBookingAmount(selectedCourt, capacity.selectedSlot, bookingType);

    return await tx.booking.create({
      data: {
        bookingCode,
        totalAmount: Number(calculatedAmount),
        bookingType: units.bookingType,
        courtUnits: units.courtUnits,
        bookingStatus: 'PENDING',
        paymentStatus: 'PENDING',
        paymentTxId: null,
        expiresAt: new Date(now.getTime() + getHoldDurationMs()),
        isOffline: false,
        guestName: null,
        guestPhone: null,
        userId: userId || null,
        turfId,
        courtId,
        slotId,
      },
      include: {
        turf: true,
        court: true,
        slot: true,
        user: {
          select: {
            name: true,
            email: true,
            phone: true
          }
        }
      }
    });
  });
};

/** A checkout item as the offer rules see it. */
const cartItemOf = (item) => ({ amount: item.totalAmount, sport: item.slot.court.type, startsAt: item.slot.startTimeUTC, endsAt: item.slot.endTimeUTC });

/**
 * Prices a checkout without holding anything (for the price shown before paying). "Any court"
 * items are priced from one of the set's courts (every court in a set has the same price).
 */
export const priceCart = async (turfId, items, now = new Date()) => {
  const slotIds = items.filter((item) => item.slotId).map((item) => item.slotId);
  const setItems = items.filter((item) => item.courtSetId);
  const [slots, setSlots] = await Promise.all([
    slotIds.length ? prisma.slot.findMany({ where: { id: { in: slotIds } }, include: { court: true } }) : [],
    setItems.length ? prisma.slot.findMany({
      where: { OR: setItems.map((item) => ({ startTimeUTC: new Date(item.startTimeUTC), court: { courtSetId: item.courtSetId, turfId } })) },
      include: { court: true },
    }) : [],
  ]);
  const slotById = new Map(slots.map((slot) => [slot.id, slot]));
  const cartItems = items.map((item) => {
    const slot = item.slotId
      ? slotById.get(item.slotId)
      : setSlots.find((candidate) => candidate.court.courtSetId === item.courtSetId && candidate.startTimeUTC.getTime() === new Date(item.startTimeUTC).getTime());
    if (!slot || slot.court.turfId !== turfId) throw httpError(400, 'One or more selected time slots are not at this venue');
    if (slot.startTimeUTC <= now) throw httpError(409, 'Cannot book slots that have already started');
    const bookingType = item.courtSetId ? 'FULL' : item.bookingType || 'FULL';
    return cartItemOf({ totalAmount: calculateBookingAmount(slot.court, slot, bookingType), slot });
  });
  return { turfId, subtotal: Number(cartItems.reduce((sum, item) => sum + item.amount, 0).toFixed(2)), items: cartItems };
};

/** No two items may name the same slot. */
const assertDistinctSlots = (items) => {
  const slotIds = items.map(({ slotId }) => slotId).filter(Boolean);
  if (new Set(slotIds).size !== slotIds.length) throw httpError(400, 'A time slot can only be selected once');
};

/**
 * Turns "any court" items ({ courtSetId, startTimeUTC }) into a free court of that set.
 *
 * Every candidate court's capacity window is locked here, together with the windows of the
 * explicitly chosen slots, in one sorted pass (the same order every booking locks in), so the
 * choice cannot race another booking. A court is free when nothing is blocked or held in its
 * window, counting this request's own picks. Items are placed in time order, keeping the court
 * picked for the hour before when it is still free, otherwise the first free court.
 */
const resolveCourtSetItems = async (tx, turfId, items, now) => {
  const setItems = items.filter((item) => item.courtSetId);
  if (!setItems.length) return items;

  const setIds = [...new Set(setItems.map((item) => item.courtSetId))];
  const sets = await tx.courtSet.findMany({ where: { id: { in: setIds }, turfId }, select: { id: true } });
  if (sets.length !== setIds.length) throw httpError(400, 'Invalid booking selection');

  const candidates = await tx.slot.findMany({
    where: {
      OR: setItems.map((item) => ({
        startTimeUTC: new Date(item.startTimeUTC),
        court: { courtSetId: item.courtSetId, turfId, status: 'ACTIVE' },
      })),
    },
    select: { id: true, courtId: true, capacityWindowId: true, startTimeUTC: true, endTimeUTC: true, court: { select: { name: true, courtSetId: true } } },
  });
  const chosenSlots = await tx.slot.findMany({
    where: { id: { in: items.filter((item) => !item.courtSetId).map((item) => item.slotId) } },
    select: { id: true, capacityWindowId: true },
  });

  const windowIds = [...new Set([...candidates, ...chosenSlots].map((slot) => slot.capacityWindowId))].sort();
  const blocked = new Set();
  const unitsInUse = new Map();
  for (const capacityWindowId of windowIds) {
    const { slots } = await lockCapacityWindow(tx, capacityWindowId);
    if (slots.some((slot) => slot.status === 'BLOCKED')) blocked.add(capacityWindowId);
    unitsInUse.set(capacityWindowId, await sumActiveUnits(tx, capacityWindowId, now));
  }
  const windowOfSlot = new Map(chosenSlots.map((slot) => [slot.id, slot.capacityWindowId]));
  for (const item of items) {
    const windowId = !item.courtSetId && windowOfSlot.get(item.slotId);
    if (windowId) unitsInUse.set(windowId, (unitsInUse.get(windowId) || 0) + getBookingUnits(item.bookingType || 'FULL'));
  }
  const isFree = (slot) => !blocked.has(slot.capacityWindowId) && !unitsInUse.get(slot.capacityWindowId);

  const courtEndingAt = new Map();
  const resolved = new Map();
  const byStart = [...setItems].sort((a, b) => new Date(a.startTimeUTC) - new Date(b.startTimeUTC));
  for (const item of byStart) {
    const start = new Date(item.startTimeUTC).getTime();
    const options = candidates
      .filter((slot) => slot.court.courtSetId === item.courtSetId && slot.startTimeUTC.getTime() === start && isFree(slot))
      .sort((a, b) => compareCourtNames(a.court.name, b.court.name));
    if (!options.length) throw httpError(409, 'No court is free at that time any more. Please pick another time.');
    const keepCourt = courtEndingAt.get(`${item.courtSetId}|${start}`);
    const pick = options.find((slot) => slot.courtId === keepCourt) || options[0];
    unitsInUse.set(pick.capacityWindowId, getBookingUnits('FULL'));
    courtEndingAt.set(`${item.courtSetId}|${pick.endTimeUTC.getTime()}`, pick.courtId);
    resolved.set(item, { courtId: pick.courtId, slotId: pick.id, bookingType: 'FULL' });
  }
  return items.map((item) => resolved.get(item) || item);
};

/**
 * Creates the held (unpaid) booking for a checkout, with the best offer applied (a typed `code`
 * is used when it works; when it does not, the checkout stops with the reason).
 */
export const createPendingBookingGroupTransaction = async (userId, turfId, requestedItems, code = null) => {
  if (!Array.isArray(requestedItems) || requestedItems.length === 0) throw httpError(400, 'Select at least one time slot');
  assertDistinctSlots(requestedItems);

  return await withCapacityTransaction(async (tx) => {
    await assertBookingUserActive(tx, userId);
    const now = new Date();
    const items = await resolveCourtSetItems(tx, turfId, requestedItems, now);
    assertDistinctSlots(items);
    const requestedSlotIds = items.map(({ slotId }) => slotId);
    const references = await tx.slot.findMany({
      where: { id: { in: requestedSlotIds } },
      select: { id: true, capacityWindowId: true }
    });
    if (references.length !== items.length) throw httpError(409, 'One or more selected time slots no longer exist');

    const capacityWindowIds = [...new Set(references.map(({ capacityWindowId }) => capacityWindowId))].sort();
    const capacities = new Map();
    for (const capacityWindowId of capacityWindowIds) {
      capacities.set(capacityWindowId, await lockCapacityWindow(tx, capacityWindowId));
    }

    const slots = await tx.slot.findMany({
      where: { id: { in: requestedSlotIds } },
      include: { court: true }
    });
    const slotById = new Map(slots.map((slot) => [slot.id, slot]));
    const turf = await tx.turf.findUnique({ where: { id: turfId }, select: { status: true } });
    if (!turf || turf.status !== 'ACTIVE') throw closedResourceError();
    const preparedItems = [];
    const requestedUnits = new Map();

    for (const item of items) {
      const slot = slotById.get(item.slotId);
      if (!slot || slot.courtId !== item.courtId || slot.court.turfId !== turfId) {
        throw httpError(400, 'All selected slots must belong to courts at this turf');
      }
      if (slot.court.turfId !== turfId) throw httpError(400, 'All selected slots must belong to courts at this turf');
      if (slot.court.status !== 'ACTIVE') throw closedResourceError();
      if (slot.startTimeUTC <= now) throw httpError(409, 'Cannot book slots that have already started');
      if (!withinBookingWindow(slot.startTimeUTC, now)) throw httpError(409, bookingWindowMessage());
      if (!['FULL', 'HALF'].includes(item.bookingType || 'FULL')) throw httpError(400, 'Invalid booking type');
      if (item.bookingType === 'HALF' && !slot.court.allowHalfCourtBooking) {
        throw httpError(400, 'Half-court booking is not available for this court');
      }

      const capacity = capacities.get(slot.capacityWindowId);
      if (capacity.slots.some((candidate) => candidate.status === 'BLOCKED')) throw unavailableError();
      const units = getBookingUnits(item.bookingType || 'FULL');
      requestedUnits.set(slot.capacityWindowId, (requestedUnits.get(slot.capacityWindowId) || 0) + units);
      preparedItems.push({
        ...item,
        bookingType: item.bookingType || 'FULL',
        courtUnits: units,
        slot,
        totalAmount: calculateBookingAmount(slot.court, slot, item.bookingType || 'FULL')
      });
    }

    const activeUnitsByWindow = new Map();
    for (const capacityWindowId of capacityWindowIds) {
      const activeUnits = await sumActiveUnits(tx, capacityWindowId, now);
      const nextUnits = activeUnits + (requestedUnits.get(capacityWindowId) || 0);
      if (nextUnits > 2) throw unavailableError();
      activeUnitsByWindow.set(capacityWindowId, nextUnits);
    }

    const subtotal = Number(preparedItems.reduce((sum, item) => sum + item.totalAmount, 0).toFixed(2));
    const applied = await applyOfferInTransaction(tx, {
      userId, code, now, cart: { turfId, subtotal, items: preparedItems.map(cartItemOf) },
    });
    const itemDiscounts = applied ? splitDiscount(applied.discount, applied.eligibleShares) : preparedItems.map(() => 0);
    const discountAmount = applied ? applied.discount : 0;
    const fundedBy = applied ? applied.offer.fundedBy : null;
    const totalAmount = Number((subtotal - discountAmount).toFixed(2));
    const expiresAt = new Date(now.getTime() + getHoldDurationMs());
    const group = await tx.bookingGroup.create({
      data: {
        userId, turfId, totalAmount, expiresAt,
        ...(applied ? {
          offerId: applied.offer.id, offerTitle: applied.offer.title, offerCode: applied.offer.code, discountAmount, discountFundedBy: fundedBy,
        } : {}),
      }
    });
    const bookings = [];
    // One entry pass for the whole booking: every slot in the group shares the code.
    const bookingCode = await generateUniqueBookingCode(tx);

    for (const [index, item] of preparedItems.entries()) {
      const itemDiscount = itemDiscounts[index];
      bookings.push(await tx.booking.create({
        data: {
          bookingCode,
          totalAmount: Number((item.totalAmount - itemDiscount).toFixed(2)),
          ...(itemDiscount ? { discountAmount: itemDiscount, discountFundedBy: fundedBy } : {}),
          bookingType: item.bookingType,
          courtUnits: item.courtUnits,
          bookingStatus: 'PENDING',
          paymentStatus: 'PENDING',
          expiresAt,
          bookingGroupId: group.id,
          userId,
          turfId,
          courtId: item.courtId,
          slotId: item.slotId
        },
        include: {
          turf: true,
          court: true,
          slot: true,
          user: { select: { name: true, email: true, phone: true } }
        }
      }));
    }

    for (const [capacityWindowId, units] of activeUnitsByWindow) {
      await updateCapacitySlotStatuses(tx, capacityWindowId, units);
    }
    return { ...group, bookings };
  });
};

/**
 * Cancels a whole multi-slot booking. A paid online booking is refunded `refundPercent` of what was
 * paid (players cancelling late get less, by the admin's refund steps; owners and admins refund in full).
 */
export const cancelBookingGroup = async (bookingGroupId, failureReason = null, onlyPending = false, ownerId = null, refundPercent = 100, cancelledBy = onlyPending ? 'SYSTEM' : null) => {
  return await withCapacityTransaction(async (tx) => {
    const { group, capacities } = await lockCapacityForBookingGroup(tx, bookingGroupId);
    await assertTurfOwnership(tx, group.turfId, ownerId);
    if (group.bookingStatus === 'CANCELLED' || (onlyPending && group.bookingStatus !== 'PENDING')) return group;

    const paymentRows = await tx.$queryRaw`
      SELECT * FROM "Payment" WHERE "bookingGroupId" = ${bookingGroupId} FOR UPDATE
    `;
    const payment = paymentRows[0] || null;
    const notificationContext = await tx.bookingGroup.findUnique({
      where: { id: bookingGroupId },
      include: { user: { select: { name: true, email: true } }, bookings: { include: { turf: true, court: true, slot: true } } }
    });
    const paid = group.paymentStatus === 'SUCCESS' || payment?.status === 'SUCCESS';
    if (paid && payment?.provider === 'RAZORPAY' && payment.razorpayPaymentId) {
      await enqueueRefundForPayment(tx, payment, failureReason || 'Booking group was cancelled', refundPercent);
    }

    const nextPaymentStatus = paid ? 'SUCCESS' : 'FAILED';
    await tx.bookingGroup.update({
      where: { id: bookingGroupId },
      data: { bookingStatus: 'CANCELLED', paymentStatus: nextPaymentStatus }
    });
    await tx.booking.updateMany({
      where: { bookingGroupId },
      data: { bookingStatus: 'CANCELLED', paymentStatus: nextPaymentStatus, cancelledBy, cancelReason: failureReason }
    });
    await enqueueBookingEmail(tx, {
      eventKey: `booking-group-cancelled:${bookingGroupId}`,
      type: 'BOOKING_CANCELLED',
      bookings: notificationContext.bookings,
      user: notificationContext.user,
      amount: notificationContext.totalAmount,
      reason: failureReason,
      cancelledBy,
    });
    if (payment && !paid) {
      await tx.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', failureReason }
      });
    }
    for (const { capacityWindow } of capacities) {
      await recalculateCapacitySlotStatuses(tx, capacityWindow.id);
    }
    return await tx.bookingGroup.findUnique({
      where: { id: bookingGroupId },
      include: { bookings: { include: { court: true, slot: true } }, payment: true }
    });
  });
};

export const cancelPendingBooking = async (bookingId, failureReason = null) => {
  const reference = await prisma.booking.findUnique({ where: { id: bookingId }, select: { bookingGroupId: true } });
  if (reference?.bookingGroupId) return await cancelBookingGroup(reference.bookingGroupId, failureReason, true);

  return await withCapacityTransaction(async (tx) => {
    const { capacityWindow, booking: lockedBooking } = await lockCapacityForBooking(tx, bookingId);
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      include: { turf: true, slot: true, court: true, payment: true, user: { select: { name: true, email: true } } }
    });
    if (!booking || lockedBooking.bookingStatus !== 'PENDING') return booking;

    const updatedBooking = await tx.booking.update({
      where: { id: bookingId },
      data: {
        bookingStatus: 'CANCELLED',
        paymentStatus: 'FAILED',
        cancelledBy: 'SYSTEM',
        cancelReason: failureReason
      }
    });

    await tx.payment.updateMany({
      where: { bookingId },
      data: {
        status: 'FAILED',
        failureReason
      }
    });

    await enqueueBookingEmail(tx, {
      eventKey: `booking-cancelled:${bookingId}`,
      type: 'BOOKING_CANCELLED',
      bookings: [booking],
      user: booking.user,
      reason: failureReason,
    });

    await recalculateCapacitySlotStatuses(tx, capacityWindow.id);
    return { ...updatedBooking, payment: booking.payment };
  });
};

/** What was paid and what came back (the refund's amount and progress). */
// For the refund tracker: when it started, when it was sent to the bank (Razorpay), the reference
// the bank knows it by, and when the payment provider finished it.
const PAYMENT_REFUND_SELECT = {
  amount: true, status: true,
  refund: { select: { amountPaise: true, status: true, createdAt: true, providerCreatedAt: true, providerRefundId: true, processedAt: true } },
};

/** What the apps show for a player's own booking (not the venue's or court's full records). */
export const MY_BOOKING_SELECT = {
  id: true, bookingCode: true, turfId: true, courtId: true, slotId: true, bookingGroupId: true,
  bookingStatus: true, paymentStatus: true, bookingType: true, totalAmount: true, createdAt: true, expiresAt: true,
  // What the offer took off this slot, and which offer (for "You saved Rs 120").
  discountAmount: true,
  // Gate check-in, who cancelled and why, and moves (for "You're in", "Called off" and "Moved").
  checkedInAt: true, cancelledBy: true, cancelReason: true, rescheduleCount: true, movedFromStartUTC: true, movedFromCourtName: true,
  // The refund of a cancelled paid booking: the payment is on the booking or on its group.
  payment: { select: PAYMENT_REFUND_SELECT },
  bookingGroup: { select: { offerTitle: true, payment: { select: PAYMENT_REFUND_SELECT } } },
  turf: { select: { id: true, name: true, location: true, googleMapsUrl: true } },
  court: { select: { id: true, name: true, type: true } },
  slot: { select: { startTimeUTC: true, endTimeUTC: true } },
};

/** Past games sent per page. */
export const PAST_BOOKINGS_PAGE = 50;

/**
 * A page of the bookings matching `where`, latest slot first: at most `limit` rows, plus any
 * sharing the last row's start time or booking group, so a page never splits a game (a later
 * page may repeat those; clients drop repeats by id). `cursor` (an ISO time, passed back as
 * `before`) asks for the next page; null at the end. `shape` is the Prisma select/include.
 */
const pageByLatestSlot = async (where, shape, limit) => {
  const page = await prisma.booking.findMany({
    where,
    ...shape,
    orderBy: [{ slot: { startTimeUTC: 'desc' } }, { id: 'desc' }],
    take: limit + 1,
  });
  const more = page.length > limit;
  const rows = page.slice(0, limit);
  const last = rows[rows.length - 1];
  if (!more || !last) return { rows, cursor: null };
  const rest = await prisma.booking.findMany({
    where: {
      ...where,
      id: { notIn: rows.map((b) => b.id) },
      OR: [
        { slot: { startTimeUTC: last.slot.startTimeUTC } },
        ...(last.bookingGroupId ? [{ bookingGroupId: last.bookingGroupId }] : []),
      ],
    },
    ...shape,
  });
  return { rows: [...rows, ...rest], cursor: last.slot.startTimeUTC.toISOString() };
};

/**
 * A player's bookings: every one not over yet (`upcoming`, soonest first) and a page of past
 * ones, most recent first, older than `before` when given (see pageByLatestSlot).
 * `pastCursor` asks for the next page, null at the end.
 */
export const findMyBookings = async (userId, { before = null, now = new Date(), pastLimit = PAST_BOOKINGS_PAGE, withUpcoming = true } = {}) => {
  const upcoming = withUpcoming
    ? await prisma.booking.findMany({
      where: { userId, slot: { endTimeUTC: { gt: now } } },
      select: MY_BOOKING_SELECT,
      orderBy: [{ slot: { startTimeUTC: 'asc' } }, { id: 'asc' }],
    })
    : [];
  const pastWhere = { userId, slot: { endTimeUTC: { lte: now }, ...(before ? { startTimeUTC: { lt: before } } : {}) } };
  const { rows: past, cursor } = await pageByLatestSlot(pastWhere, { select: MY_BOOKING_SELECT }, pastLimit);
  return { upcoming, past, pastCursor: cursor };
};

/** Games the player has played: confirmed bookings that have ended. */
export const countPlayedBookings = (userId, now = new Date()) => prisma.booking.count({
  where: { userId, bookingStatus: 'CONFIRMED', slot: { endTimeUTC: { lte: now } } },
});

/** The website's booking list: everything still to come and the latest 200 past bookings. */
export const findBookingsByUserId = async (userId) => {
  const { upcoming, past } = await findMyBookings(userId, { pastLimit: 200 });
  return [...upcoming, ...past];
};

export const findBookingById = async (bookingId) => {
  return await prisma.booking.findUnique({
    where: { id: bookingId }
  });
};

export const findBookingGroupById = async (bookingGroupId) => {
  return await prisma.bookingGroup.findUnique({
    where: { id: bookingGroupId },
    include: { bookings: true, payment: true }
  });
};

/** What the owner screens show of a booking: the venue, court and slot, and who booked. */
const OWNER_BOOKING_INCLUDE = {
  turf: { select: { id: true, name: true, location: true } },
  court: { select: { id: true, name: true, type: true } },
  slot: { select: { id: true, startTimeUTC: true, endTimeUTC: true, status: true } },
  user: {
    select: {
      name: true,
      email: true,
      phone: true
    }
  }
};

/** Owner bookings start with the slots of the last this-many days and everything after. */
export const OWNER_RECENT_DAYS = 30;
/** Older owner bookings sent per page. */
export const OWNER_BOOKINGS_PAGE = 100;

/**
 * Bookings at the owner's turfs. By default the recent ones (slots from OWNER_RECENT_DAYS ago
 * on, upcoming included), newest booking first; with `before`, a page of older ones (see
 * pageByLatestSlot). `olderCursor` asks for older bookings, null when there are none.
 */
export const findOwnerBookings = async (ownerId, { before = null, now = new Date() } = {}) => {
  const atOwnersTurfs = { turf: { ownerId } };
  const shape = { include: OWNER_BOOKING_INCLUDE };
  if (before) {
    const { rows, cursor } = await pageByLatestSlot({ ...atOwnersTurfs, slot: { startTimeUTC: { lt: before } } }, shape, OWNER_BOOKINGS_PAGE);
    return { bookings: rows, olderCursor: cursor };
  }
  const since = new Date(now.getTime() - OWNER_RECENT_DAYS * 24 * 60 * 60 * 1000);
  const [bookings, older] = await Promise.all([
    prisma.booking.findMany({ where: { ...atOwnersTurfs, slot: { startTimeUTC: { gte: since } } }, ...shape, orderBy: { createdAt: 'desc' } }),
    prisma.booking.findFirst({ where: { ...atOwnersTurfs, slot: { startTimeUTC: { lt: since } } }, select: { id: true } }),
  ]);
  return { bookings, olderCursor: older ? since.toISOString() : null };
};

/** Start of the first slot and end of the last slot of a booking (its whole group when it has one). */
const bookingTimes = async (bookingId) => {
  const reference = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { userId: true, bookingGroupId: true, bookingStatus: true, slot: { select: { startTimeUTC: true, endTimeUTC: true } } },
  });
  if (!reference) return null;
  const slots = reference.bookingGroupId
    ? (await prisma.booking.findMany({ where: { bookingGroupId: reference.bookingGroupId }, select: { slot: { select: { startTimeUTC: true, endTimeUTC: true } } } })).map((b) => b.slot)
    : [reference.slot];
  return {
    ...reference,
    startsAt: new Date(Math.min(...slots.map((s) => s.startTimeUTC.getTime()))),
    endsAt: new Date(Math.max(...slots.map((s) => s.endTimeUTC.getTime()))),
  };
};

/**
 * How long before the first slot players can still cancel (and get a refund).
 * Set by the super admin (platform settings); defaults to PLAYER_CANCEL_CUTOFF_MINUTES, else 0: until the game starts.
 */
export const playerCancelCutoffMinutes = () => getPlatformSetting('playerCancelCutoffMinutes');

/**
 * Owner / admin status change. Cancelling refunds a paid online booking, so a game that
 * has already been played cannot be cancelled here.
 */
export const updateBookingStatus = async (bookingId, status, ownerId = null, reason = null, refundPercent = 100, cancelledBy = ownerId ? 'VENUE' : 'ADMIN') => {
  // What the player sees ("Called off by the venue · Rain"), the refund note and the email's details line.
  reason = reason || (cancelledBy === 'VENUE' ? 'Cancelled by the venue' : 'Cancelled by TurfArena');
  const times = await bookingTimes(bookingId);
  if (!times) throw httpError(404, 'Booking not found');
  if (status === 'CANCELLED' && times.endsAt <= new Date()) {
    throw httpError(409, 'This game has already been played and cannot be cancelled');
  }
  if (times.bookingGroupId && status === 'CANCELLED') {
    return await cancelBookingGroup(times.bookingGroupId, reason, false, ownerId, refundPercent, cancelledBy);
  }

  return await withCapacityTransaction(async (tx) => {
    const { capacityWindow, booking: lockedBooking } = await lockCapacityForBooking(tx, bookingId);
    const booking = await tx.booking.findUnique({ where: { id: bookingId }, include: { turf: true, slot: true, court: true, user: { select: { name: true, email: true } } } });
    if (!booking) throw httpError(404, 'Booking not found');
    await assertTurfOwnership(tx, booking.turfId, ownerId);
    if (lockedBooking.bookingStatus === 'CANCELLED' && status !== 'CANCELLED') {
      throw httpError(409, 'Cancelled bookings cannot be reopened');
    }
    if (status === 'PENDING' && lockedBooking.bookingStatus !== 'PENDING') {
      throw httpError(409, 'Booking cannot transition back to pending');
    }
    if (status === 'CONFIRMED' && booking.paymentStatus !== 'SUCCESS') {
      throw httpError(409, 'Booking cannot be confirmed before successful payment');
    }

    const updatedBooking = await tx.booking.update({
      where: { id: bookingId },
      data: { bookingStatus: status, ...(status === 'CANCELLED' ? { cancelledBy, cancelReason: reason } : {}) }
    });

    if (status === 'CANCELLED') {
      if (booking.paymentStatus === 'SUCCESS' && !booking.isOffline) {
        const paymentRows = await tx.$queryRaw`SELECT * FROM "Payment" WHERE "bookingId" = ${bookingId} FOR UPDATE`;
        if (paymentRows[0]) await enqueueRefundForPayment(tx, paymentRows[0], reason, refundPercent);
      }
      await enqueueBookingEmail(tx, {
        eventKey: `booking-cancelled:${bookingId}`,
        type: 'BOOKING_CANCELLED',
        bookings: [booking],
        user: booking.user,
        reason,
        cancelledBy,
      });
      await recalculateCapacitySlotStatuses(tx, capacityWindow.id);
    }

    return updatedBooking;
  });
};

/** Why a player can no longer cancel a confirmed booking that starts at `startsAt`, or null. */
const playerCancelProblem = (startsAt, now) => {
  const cutoffMinutes = playerCancelCutoffMinutes();
  if (now.getTime() <= startsAt.getTime() - cutoffMinutes * 60_000) return null;
  return cutoffMinutes
    ? `Bookings can only be cancelled up to ${cutoffMinutes} minutes before the game starts`
    : 'This game has already started and cannot be cancelled';
};

/** What the player paid online for a booking (the whole checkout when it has several slots). */
const paidOnline = async (bookingId, bookingGroupId) => {
  const payment = await prisma.payment.findFirst({
    where: bookingGroupId ? { bookingGroupId } : { bookingId },
    select: { amount: true, status: true, provider: true },
  });
  return payment?.status === 'SUCCESS' && payment.provider === 'RAZORPAY' ? payment.amount : 0;
};

/**
 * What cancelling now would mean for the player: whether they can, and how much comes back
 * (by the admin's refund steps). Shown before they confirm.
 */
export const playerCancelPreview = async (bookingId, userId, now = new Date()) => {
  const times = await bookingTimes(bookingId);
  if (!times || times.userId !== userId) throw httpError(404, 'Booking not found');
  if (times.bookingStatus === 'CANCELLED') return { canCancel: false, reason: 'This booking is already cancelled' };
  if (times.bookingStatus === 'PENDING') return { canCancel: true, paid: 0, refundPercent: 0, refundAmount: 0 };
  const problem = playerCancelProblem(times.startsAt, now);
  if (problem) return { canCancel: false, reason: problem };
  const paid = await paidOnline(bookingId, times.bookingGroupId);
  const refundPercent = refundPercentFor(await getRefundSteps(), (times.startsAt.getTime() - now.getTime()) / 3_600_000);
  return { canCancel: true, paid, refundPercent, refundAmount: Math.round(paid * refundPercent) / 100 };
};

/**
 * A player cancels their own booking (the whole booking when it has several slots). Allowed until
 * the cancel cutoff before the first slot; a paid online booking is refunded by the admin's refund
 * steps (in full when there are none). An unpaid booking still at checkout is simply released.
 */
export const cancelBookingByPlayer = async (bookingId, userId, now = new Date()) => {
  const times = await bookingTimes(bookingId);
  // Someone else's booking reads as missing, so ids cannot be probed.
  if (!times || times.userId !== userId) throw httpError(404, 'Booking not found');
  if (times.bookingStatus === 'CANCELLED') throw httpError(409, 'This booking is already cancelled');
  if (times.bookingStatus === 'PENDING') return await cancelPendingBooking(bookingId, 'Checkout cancelled by player');

  const problem = playerCancelProblem(times.startsAt, now);
  if (problem) throw httpError(409, problem);
  const refundPercent = refundPercentFor(await getRefundSteps(), (times.startsAt.getTime() - now.getTime()) / 3_600_000);
  const reason = refundPercent >= 100 ? 'Booking cancelled by player'
    : refundPercent > 0 ? `Booking cancelled by player (${refundPercent}% refund)` : 'Booking cancelled by player (no refund this close to the game)';
  return await updateBookingStatus(bookingId, 'CANCELLED', null, reason, refundPercent, 'PLAYER');
};

export const createOfflineBookingTransaction = async (turfId, courtId, slotId, guestName, guestPhone, bookingType = 'FULL', ownerId = null, guestEmail = null) => {
  return await withCapacityTransaction(async (tx) => {
    const now = new Date();
    const capacity = await lockCapacityForSlot(tx, slotId);
    await assertTurfOwnership(tx, capacity.court.turfId, ownerId);
    validateBookingSelection(capacity, turfId, courtId);
    if (capacity.selectedSlot.startTimeUTC <= now) {
      throw httpError(409, 'Cannot book slots that have already started');
    }

    if (capacity.court.status !== 'ACTIVE') throw closedResourceError();
    const turf = await tx.turf.findUnique({ where: { id: turfId }, select: { status: true } });
    if (!turf || turf.status !== 'ACTIVE') throw closedResourceError();
    const units = await assertAndApplySlotCapacity(tx, capacity, bookingType, now);
    const totalAmount = calculateBookingAmount(capacity.court, capacity.selectedSlot, bookingType);

    // 3. Create offline booking
    const bookingCode = await generateUniqueBookingCode(tx);
    const newBooking = await tx.booking.create({
      data: {
        bookingCode,
        totalAmount,
        bookingType: units.bookingType,
        courtUnits: units.courtUnits,
        isOffline: true,
        guestName,
        guestPhone,
        guestEmail,
        bookingStatus: 'CONFIRMED',
        paymentStatus: 'SUCCESS',
        paymentTxId: `OFFLINE_${Date.now()}`,
        turfId: turfId,
        courtId: courtId,
        slotId: slotId,
      },
      include: { turf: true, court: true, slot: true }
    });

    await enqueueBookingEmail(tx, {
      eventKey: `booking-confirmed:${newBooking.id}`,
      type: 'BOOKING_CONFIRMED',
      bookings: [newBooking],
      recipient: guestEmail,
    });

    return newBooking;
  });
};
