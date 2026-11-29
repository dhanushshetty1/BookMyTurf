import express from 'express';
import { cancelOwnBooking, createBooking, getMyBookings, getMyBookingsPage, getOwnerBookings, getOwnerOverview, updateStatus, createOfflineBooking } from './booking.controller.js';
import { protect, authorizeOwnerOrAdmin } from '../../core/middlewares/auth.middleware.js';
import { validateRequest } from '../../core/middlewares/validation.middleware.js';
import { bookingIdParamsSchema, myBookingsQuerySchema, updateBookingStatusSchema, createOfflineBookingSchema } from './booking.validation.js';

const router = express.Router();

router.post('/', protect, createBooking);
router.get('/mybookings', protect, getMyBookings);
// The apps' paged list: upcoming + latest past games, `?before=` for older ones.
router.get('/mine', protect, validateRequest(myBookingsQuerySchema), getMyBookingsPage);
// Players cancel their own bookings here; the status route below is for owners and admins.
router.post('/:id/cancel', protect, validateRequest(bookingIdParamsSchema), cancelOwnBooking);

// Owner Routes
// The owner dashboard's Today view: today's games, revenue, occupancy and the last 7 days.
router.get('/owner/overview', protect, authorizeOwnerOrAdmin, getOwnerOverview);
router.get('/owner', protect, authorizeOwnerOrAdmin, validateRequest(myBookingsQuerySchema), getOwnerBookings);
router.patch('/:id/status', protect, authorizeOwnerOrAdmin, validateRequest(updateBookingStatusSchema), updateStatus);
router.post('/offline', protect, authorizeOwnerOrAdmin, validateRequest(createOfflineBookingSchema), createOfflineBooking);

export default router;
