import { z } from 'zod';
import { phoneSchema } from '../../core/utils/phone.js';

export const bookingIdParamsSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid booking ID') }),
});

export const updateBookingStatusSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid booking ID') }),
  body: z.object({ status: z.enum(['PENDING', 'CONFIRMED', 'CANCELLED']) }).strict(),
});

export const createOfflineBookingSchema = z.object({
  body: z.object({
    turfId: z.string().uuid('Invalid turf ID'),
    courtId: z.string().uuid('Invalid court ID'),
    slotId: z.string().uuid('Invalid slot ID'),
    guestName: z.string().trim().min(2, 'Guest name is required').max(100),
    guestPhone: phoneSchema,
    guestEmail: z.string().trim().email('Enter a valid guest email').max(254).optional().or(z.literal('')),
    bookingType: z.enum(['FULL', 'HALF']).default('FULL'),
  }).strict(),
});

/** `GET /bookings/mine` and `/bookings/owner` `?before=<ISO time>`: the cursor from an earlier page. */
export const myBookingsQuerySchema = z.object({
  query: z.object({ before: z.string().datetime({ offset: true }).optional() }),
});
