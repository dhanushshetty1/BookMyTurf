import { z } from 'zod';

export const bookingItemSchema = z.union([
  // A specific court and slot.
  z.object({
    courtId: z.string().uuid('Invalid court ID'),
    slotId: z.string().uuid('Invalid slot ID'),
    bookingType: z.enum(['FULL', 'HALF']).default('FULL')
  }),
  // "Any court" in a court set: the server books a free court for that start time.
  z.object({
    courtSetId: z.string().uuid('Invalid court set ID'),
    startTimeUTC: z.iso.datetime({ offset: true, message: 'Invalid start time' }),
  }),
]);

export const createPaymentOrderSchema = z.object({
  body: z.union([
    z.object({
      turfId: z.string().uuid('Invalid turf ID'),
      courtId: z.string().uuid('Invalid court ID'),
      slotId: z.string().uuid('Invalid slot ID'),
      bookingType: z.enum(['FULL', 'HALF']).default('FULL')
    }),
    z.object({
      turfId: z.string().uuid('Invalid turf ID'),
      items: z.array(bookingItemSchema).min(1, 'Select at least one time slot').max(50, 'A booking can contain at most 50 time slots'),
      // A coupon code the player typed (the best automatic offer applies either way).
      code: z.string().trim().max(30, 'That code is too long').optional()
    })
  ])
});

const singleVerifySchema = z.object({
  bookingId: z.string().uuid('Invalid booking ID'),
  razorpay_order_id: z.string().min(1, 'Razorpay order ID is required'),
  razorpay_payment_id: z.string().min(1, 'Razorpay payment ID is required'),
  razorpay_signature: z.string().min(1, 'Razorpay signature is required')
});

const groupVerifySchema = z.object({
  bookingGroupId: z.string().uuid('Invalid booking group ID'),
  razorpay_order_id: z.string().min(1, 'Razorpay order ID is required'),
  razorpay_payment_id: z.string().min(1, 'Razorpay payment ID is required'),
  razorpay_signature: z.string().min(1, 'Razorpay signature is required')
});

export const verifyPaymentSchema = z.object({
  body: z.union([singleVerifySchema, groupVerifySchema])
});

export const cancelPaymentSchema = z.object({
  body: z.union([
    z.object({
      bookingId: z.string().uuid('Invalid booking ID'),
      reason: z.string().max(200).optional()
    }),
    z.object({
      bookingGroupId: z.string().uuid('Invalid booking group ID'),
      reason: z.string().max(200).optional()
    })
  ])
});
