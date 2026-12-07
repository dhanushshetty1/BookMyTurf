import * as bookingRepo from './booking.repo.js';
import { findOwnerOverview, findOwnerDay } from './owner-overview.repo.js';
import * as checkInRepo from './check-in.repo.js';
import * as rescheduleRepo from './reschedule.repo.js';

export const getUserBookings = async (userId) => {
  return await bookingRepo.findBookingsByUserId(userId);
};

/**
 * The apps' "my bookings": upcoming ones, the latest page of past ones and how many games
 * were played. With `before` (a cursor from an earlier page) only the next page of past ones.
 */
export const getMyBookingsPage = async (userId, before = null) => {
  if (before) {
    const { past, pastCursor } = await bookingRepo.findMyBookings(userId, { before: new Date(before), withUpcoming: false });
    return { bookings: past, pastCursor };
  }
  const [{ upcoming, past, pastCursor }, played] = await Promise.all([
    bookingRepo.findMyBookings(userId),
    bookingRepo.countPlayedBookings(userId),
  ]);
  return { bookings: [...upcoming, ...past], pastCursor, played };
};

/** Recent bookings at the owner's turfs, or with `before` a page of older ones; plus the cursor for older ones. */
export const getOwnerBookings = async (ownerId, before = null) =>
  bookingRepo.findOwnerBookings(ownerId, { before: before ? new Date(before) : null });

export const getOwnerOverview = (ownerId) => findOwnerOverview(ownerId);

/** The owner's day board: every court's slots and bookings on one India day. */
export const getOwnerDay = (ownerId, date) => findOwnerDay(ownerId, date);

export const updateStatus = async (bookingId, status, ownerId = null, reason = null) => {
  return await bookingRepo.updateBookingStatus(bookingId, status, ownerId, reason);
};

/** The venue checks in the pass a player shows at the gate. */
export const checkIn = (code, ownerId = null, { early = false } = {}) => checkInRepo.checkInByCode(code, ownerId, new Date(), { early });
/** Takes back a check-in made by mistake. */
export const undoCheckIn = (code, ownerId = null) => checkInRepo.undoCheckIn(code, ownerId);

/** Whether the player's own pass has been checked in (polled while it is open). */
export const checkInStatus = (bookingId, userId) => checkInRepo.checkInStatus(bookingId, userId);

/** The free times one of the player's bookings can move to on a day. */
export const rescheduleOptions = (bookingId, userId, date) => rescheduleRepo.rescheduleOptions(bookingId, userId, date);

/** Move the player's booking to another time (free, same venue and price). */
export const reschedule = (bookingId, userId, slotId) => rescheduleRepo.rescheduleBooking(bookingId, userId, slotId);

/** A player cancels their own booking (refunded in full when paid online). */
export const cancelOwnBooking = async (bookingId, userId) => {
  return await bookingRepo.cancelBookingByPlayer(bookingId, userId);
};

/** Whether the player can cancel now, and how much they would get back. */
export const previewOwnCancellation = (bookingId, userId) => bookingRepo.playerCancelPreview(bookingId, userId);

export const addOfflineBooking = async (turfId, courtId, slotId, guestName, guestPhone, bookingType = 'FULL', ownerId = null, guestEmail = null) => {
  try {
    return await bookingRepo.createOfflineBookingTransaction(turfId, courtId, slotId, guestName, guestPhone, bookingType, ownerId, guestEmail);
  } catch (error) {
    if (error.message === 'Slot is no longer available') {
      const err = new Error('Slot is no longer available');
      err.status = 409;
      throw err;
    }
    if (error.message === 'Half-court booking is not available for this court' || error.message === 'Cannot book slots that have already started') {
      const err = new Error(error.message);
      err.status = 400;
      throw err;
    }
    throw error;
  }
};
