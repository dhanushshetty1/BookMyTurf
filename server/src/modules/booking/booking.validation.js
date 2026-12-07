import { z } from 'zod';
import { phoneSchema } from '../../core/utils/phone.js';

export const bookingIdParamsSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid booking ID') }),
});

export const updateBookingStatusSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid booking ID') }),
  // `reason`: why the venue called it off ("Rain", "Maintenance"…), shown to the player.
  body: z.object({ status: z.enum(['PENDING', 'CONFIRMED', 'CANCELLED']), reason: z.string().trim().min(2).max(120).optional() }).strict(),
});

/** The owner checks in a pass: the code typed, or what the QR held ("turfarena:entry:145204"). */
export const checkInSchema = z.object({
  body: z.object({
    code: z.string().trim().min(4, 'Enter the entry code').max(64),
    /** The owner lets the player in before check-in opens (same day only). */
    early: z.boolean().optional(),
  }).strict(),
});

export const undoCheckInSchema = z.object({
  body: z.object({ code: z.string().trim().min(4, 'Enter the entry code').max(64) }).strict(),
});

/** Free times a booking can move to on one India day. */
export const rescheduleOptionsSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid booking ID') }),
  query: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Pick a date') }),
});

export const rescheduleSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid booking ID') }),
  body: z.object({ slotId: z.string().uuid('Pick a time') }).strict(),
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
/** The day board's day: an India date, YYYY-MM-DD (today when left out). */
export const ownerDayQuerySchema = z.object({
  query: z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-07')
    .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Use a real date').optional() }),
});

export const myBookingsQuerySchema = z.object({
  query: z.object({ before: z.string().datetime({ offset: true }).optional() }),
});
