import express from 'express';
import { cancelOwnBooking, previewOwnCancellation, createBooking, getMyBookings, getMyBookingsPage, getOwnerBookings, getOwnerOverview, getOwnerDay, updateStatus, createOfflineBooking, checkIn, undoCheckIn, checkInStatus, rescheduleOptions, reschedule } from './booking.controller.js';
import { protect, authorizeOwnerOrAdmin } from '../../core/middlewares/auth.middleware.js';
import { validateRequest } from '../../core/middlewares/validation.middleware.js';
import { bookingIdParamsSchema, myBookingsQuerySchema, ownerDayQuerySchema, updateBookingStatusSchema, createOfflineBookingSchema, checkInSchema, undoCheckInSchema, rescheduleOptionsSchema, rescheduleSchema } from './booking.validation.js';

const router = express.Router();

router.post('/', protect, createBooking);
router.get('/mybookings', protect, getMyBookings);
// The apps' paged list: upcoming + latest past games, `?before=` for older ones.
router.get('/mine', protect, validateRequest(myBookingsQuerySchema), getMyBookingsPage);
// Players cancel their own bookings here; the status route below is for owners and admins.
router.get('/:id/cancel-preview', protect, validateRequest(bookingIdParamsSchema), previewOwnCancellation);
router.post('/:id/cancel', protect, validateRequest(bookingIdParamsSchema), cancelOwnBooking);
// Players move a booking to another free time (same venue, sport and price), and their open pass
// asks whether the venue has checked it in yet.
router.get('/:id/reschedule-options', protect, validateRequest(rescheduleOptionsSchema), rescheduleOptions);
router.post('/:id/reschedule', protect, validateRequest(rescheduleSchema), reschedule);
router.get('/:id/check-in', protect, validateRequest(bookingIdParamsSchema), checkInStatus);

// Owner Routes
// The owner dashboard's Today view: today's games, revenue, occupancy and the last 7 days.
router.get('/owner/overview', protect, authorizeOwnerOrAdmin, getOwnerOverview);
// The day board: every court's slots and bookings on one India day.
router.get('/owner/day', protect, authorizeOwnerOrAdmin, validateRequest(ownerDayQuerySchema), getOwnerDay);
router.get('/owner', protect, authorizeOwnerOrAdmin, validateRequest(myBookingsQuerySchema), getOwnerBookings);
router.patch('/:id/status', protect, authorizeOwnerOrAdmin, validateRequest(updateBookingStatusSchema), updateStatus);
// The venue checks in the pass a player shows at the gate (scanned QR or typed code).
router.post('/owner/check-in', protect, authorizeOwnerOrAdmin, validateRequest(checkInSchema), checkIn);
// Takes back a check-in (the wrong pass was scanned).
router.post('/owner/check-in/undo', protect, authorizeOwnerOrAdmin, validateRequest(undoCheckInSchema), undoCheckIn);
router.post('/offline', protect, authorizeOwnerOrAdmin, validateRequest(createOfflineBookingSchema), createOfflineBooking);

export default router;
