// Moving a booking: a player swaps their time for another free one at the same venue, same
// sport and same price, at no charge (the platform sets how many moves a booking gets). The
// payment, offer and entry pass stay as they were.
import prisma from '../../core/config/db.js';
import { getPlatformSetting } from '../../core/config/platform-settings.js';
import { httpError } from '../../core/utils/http-error.js';
import { istDayRange, withinBookingWindow, bookingWindowMessage } from '../../core/utils/booking-window.js';
import { enqueueBookingEmail } from '../../core/services/booking-email.helpers.js';
import { lockCapacityWindow, recalculateCapacitySlotStatuses, withCapacityTransaction } from './capacity-window.repo.js';
import { assertAndApplySlotCapacity, calculateBookingAmount, MY_BOOKING_SELECT, playerCancelCutoffMinutes } from './booking.repo.js';

const MOVABLE_INCLUDE = {
  court: true,
  slot: true,
  turf: { select: { id: true, name: true, status: true } },
  bookingGroup: { select: { _count: { select: { bookings: true } } } },
};

/** The full price of a booking before any offer: a new time must cost exactly this. */
export const listPrice = (booking) => Math.round((Number(booking.totalAmount) + Number(booking.discountAmount || 0)) * 100) / 100;

/** Why a player can't move this booking now, or null. */
export const rescheduleProblem = (booking, now = new Date(), limit = getPlatformSetting('playerReschedulesPerBooking'), cutoffMinutes = playerCancelCutoffMinutes()) => {
  if (booking.bookingStatus !== 'CONFIRMED') return 'Only confirmed bookings can be rescheduled.';
  if ((booking.bookingGroup?._count?.bookings || 1) > 1) return 'Bookings with more than one time can\'t be rescheduled yet. Cancel it and book again instead.';
  if (limit <= 0) return 'Rescheduling is turned off right now.';
  if (booking.rescheduleCount >= limit) return limit === 1 ? 'This booking has already been rescheduled once.' : `This booking has already been rescheduled ${limit} times.`;
  if (booking.checkedInAt) return 'This booking is already checked in at the venue.';
  if (now.getTime() > booking.slot.startTimeUTC.getTime() - cutoffMinutes * 60_000) {
    return cutoffMinutes ? `Bookings can only be rescheduled up to ${cutoffMinutes} minutes before the game starts.` : 'This game has already started.';
  }
  return null;
};

const findPlayersBooking = async (bookingId, userId) => {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: MOVABLE_INCLUDE });
  // Someone else's booking reads as missing, so ids cannot be probed.
  if (!booking || booking.userId !== userId) throw httpError(404, 'Booking not found');
  return booking;
};

/** A slot the booking could move to: same venue and sport, open, room for it, same price. */
const fitsMove = (booking, slot, court, now) => court.turfId === booking.turfId
  && court.type === booking.court.type
  && court.status === 'ACTIVE'
  && slot.startTimeUTC > now
  && withinBookingWindow(slot.startTimeUTC, now)
  && slot.capacityWindowId !== booking.slot.capacityWindowId
  && (booking.bookingType === 'HALF' ? court.allowHalfCourtBooking && ['AVAILABLE', 'PARTIALLY_BOOKED'].includes(slot.status) : slot.status === 'AVAILABLE')
  && calculateBookingAmount(court, slot, booking.bookingType) === listPrice(booking);

/**
 * The free times on `dateKey` (India date) this booking can move to, or why it can't move.
 * What it shows is a guide: the move itself checks again under lock.
 */
export const rescheduleOptions = async (bookingId, userId, dateKey, now = new Date()) => {
  const booking = await findPlayersBooking(bookingId, userId);
  const base = { price: listPrice(booking), movesLeft: Math.max(0, getPlatformSetting('playerReschedulesPerBooking') - booking.rescheduleCount) };
  const problem = rescheduleProblem(booking, now) || (booking.turf.status !== 'ACTIVE' ? 'This venue is closed for booking right now.' : null);
  if (problem) return { ...base, canMove: false, reason: problem, slots: [] };

  const { start, end } = istDayRange(dateKey);
  const slots = await prisma.slot.findMany({
    where: {
      startTimeUTC: { gte: start > now ? start : now, lt: end },
      court: { turfId: booking.turfId, type: booking.court.type },
      status: { not: 'BLOCKED' },
    },
    include: { court: true },
    orderBy: [{ startTimeUTC: 'asc' }],
  });
  return {
    ...base,
    canMove: true,
    slots: slots.filter((slot) => fitsMove(booking, slot, slot.court, now)).map((slot) => ({
      slotId: slot.id, courtId: slot.courtId, courtName: slot.court.name, startTimeUTC: slot.startTimeUTC, endTimeUTC: slot.endTimeUTC,
    })),
  };
};

/** Move the player's booking to `slotId`. Returns the booking as the apps show it. */
export const rescheduleBooking = async (bookingId, userId, slotId, now = new Date()) => withCapacityTransaction(async (tx) => {
  const reference = await tx.booking.findUnique({ where: { id: bookingId }, select: { userId: true, slot: { select: { capacityWindowId: true } } } });
  if (!reference || reference.userId !== userId) throw httpError(404, 'Booking not found');
  const target = await tx.slot.findUnique({ where: { id: slotId }, include: { court: true } });
  if (!target) throw httpError(409, 'That time is no longer available. Pick another.');
  const from = reference.slot.capacityWindowId;
  if (target.capacityWindowId === from) throw httpError(409, 'Pick a different time.');

  // Both capacity windows, locked in id order (as group bookings do) so two moves can't deadlock.
  const locked = {};
  for (const windowId of [from, target.capacityWindowId].sort()) locked[windowId] = await lockCapacityWindow(tx, windowId);
  await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
  const booking = await tx.booking.findUnique({ where: { id: bookingId }, include: { ...MOVABLE_INCLUDE, user: { select: { name: true, email: true } } } });

  const problem = rescheduleProblem(booking, now) || (booking.turf.status !== 'ACTIVE' ? 'This venue is closed for booking right now.' : null);
  if (problem) throw httpError(409, problem);
  const capacity = locked[target.capacityWindowId];
  const lockedSlot = capacity.slots.find((slot) => slot.id === slotId);
  if (!lockedSlot || !fitsMove(booking, lockedSlot, target.court, now)) {
    if (lockedSlot && !withinBookingWindow(lockedSlot.startTimeUTC, now)) throw httpError(409, bookingWindowMessage());
    throw httpError(409, 'That time is no longer available. Pick another.');
  }

  await assertAndApplySlotCapacity(tx, { ...capacity, selectedSlot: lockedSlot, court: target.court }, booking.bookingType, now);
  const moved = await tx.booking.update({
    where: { id: bookingId },
    data: {
      slotId, courtId: target.courtId,
      rescheduleCount: { increment: 1 },
      movedFromStartUTC: booking.slot.startTimeUTC,
      movedFromCourtName: booking.court.name,
    },
    select: MY_BOOKING_SELECT,
  });
  await recalculateCapacitySlotStatuses(tx, from, now);
  await enqueueBookingEmail(tx, {
    eventKey: `booking-rescheduled:${bookingId}:${booking.rescheduleCount + 1}`,
    type: 'BOOKING_RESCHEDULED',
    bookings: [{ ...booking, court: target.court, slot: lockedSlot, turf: booking.turf }],
    user: booking.user,
  });
  return moved;
});
