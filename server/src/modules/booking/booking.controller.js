import * as bookingService from './booking.service.js';

export const createBooking = (_req, res) => res.status(410).json({
  message: 'Online bookings must be created through the payment flow.'
});

export const getMyBookings = async (req, res, next) => {
  try {
    const bookings = await bookingService.getUserBookings(req.user.id);
    res.json(bookings);
  } catch (error) {
    next(error);
  }
};

export const getMyBookingsPage = async (req, res, next) => {
  try {
    res.json(await bookingService.getMyBookingsPage(req.user.id, req.query.before || null));
  } catch (error) {
    next(error);
  }
};

export const getOwnerBookings = async (req, res, next) => {
  try {
    const { bookings, olderCursor } = await bookingService.getOwnerBookings(req.user.id, req.query.before || null);
    // Still a plain list for existing screens; `?before=<this>` loads older bookings.
    if (olderCursor) res.setHeader('X-Older-Cursor', olderCursor);
    res.json(bookings);
  } catch (error) {
    next(error);
  }
};

export const getOwnerOverview = async (req, res, next) => {
  try {
    res.json(await bookingService.getOwnerOverview(req.user.id));
  } catch (error) {
    next(error);
  }
};

export const updateStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const ownerId = req.user.role === 'OWNER' ? req.user.id : null;
    const booking = await bookingService.updateStatus(id, status, ownerId);
    res.json(booking);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};

export const cancelOwnBooking = async (req, res, next) => {
  try {
    res.json(await bookingService.cancelOwnBooking(req.params.id, req.user.id));
  } catch (error) {
    next(error);
  }
};

export const createOfflineBooking = async (req, res, next) => {
  try {
    const { turfId, courtId, slotId, guestName, guestPhone, guestEmail, bookingType = 'FULL' } = req.body;
    const ownerId = req.user.role === 'OWNER' ? req.user.id : null;
    const booking = await bookingService.addOfflineBooking(turfId, courtId, slotId, guestName, guestPhone, bookingType, ownerId, guestEmail);
    res.status(201).json(booking);
  } catch (error) {
    if (error.status) res.status(error.status);
    next(error);
  }
};
