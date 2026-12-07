import { z } from 'zod';
import { OFFER_KIND_KEYS } from './offer.rules.js';
import { bookingItemSchema } from '../payment/payment.validation.js';

const SPORTS = ['TENNIS', 'CRICKET', 'FOOTBALL', 'PICKLEBALL', 'BADMINTON'];
const money = (label) => z.number({ message: `${label} must be a number` }).positive(`${label} must be more than 0`).max(100_000, `${label} is too large`);
const count = (label, min, max) => z.number().int(`${label} must be a whole number`).min(min, `${label} must be at least ${min}`).max(max, `${label} can be at most ${max}`);
const optional = (schema) => schema.nullish().transform((value) => value ?? null);

/**
 * An offer as the admin and owner forms send it. Fields that do not belong to the kind are
 * dropped by the service; what each kind needs is checked here.
 */
export const offerInputSchema = z.object({
  kind: z.enum(OFFER_KIND_KEYS),
  title: z.string().trim().min(3, 'Give the offer a name of at least 3 characters').max(60, 'Keep the name under 60 characters'),
  turfId: optional(z.string().uuid('Choose a venue')),
  code: optional(z.string().trim().transform((value) => value.replace(/[\s-]/g, '').toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9]{4,15}$/, 'Codes are 4 to 15 letters or numbers'))),
  showCode: z.boolean().default(true),
  discountType: z.enum(['FLAT', 'PERCENT']),
  discountValue: money('The discount'),
  maxDiscount: optional(money('The most a booking can save')),
  minAmount: optional(z.number().min(0, 'The minimum booking amount cannot be negative').max(100_000)),
  everyN: optional(count('Bookings needed', 2, 100)),
  firstN: optional(count('Number of bookings', 1, 20)),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).max(7).default([]).transform((days) => [...new Set(days)].sort((a, b) => a - b)),
  startMinute: optional(count('Start time', 0, 1439)),
  endMinute: optional(count('End time', 1, 1440)),
  minHours: optional(z.number().min(1, 'At least 1 hour').max(12, 'At most 12 hours').refine((h) => Number.isInteger(h * 2), 'Use whole or half hours')),
  sports: z.array(z.enum(SPORTS)).max(SPORTS.length).default([]).transform((list) => [...new Set(list)]),
  startsAt: optional(z.iso.datetime({ offset: true, message: 'Invalid start date' })),
  endsAt: optional(z.iso.datetime({ offset: true, message: 'Invalid end date' })),
  totalLimit: optional(count('Total uses', 1, 1_000_000)),
  perPlayerLimit: optional(count('Uses per player', 1, 1000)),
  isActive: z.boolean().default(true),
}).strict().superRefine((offer, ctx) => {
  const need = (field, message) => { if (offer[field] === null || offer[field] === undefined) ctx.addIssue({ code: 'custom', path: [field], message }); };
  if (offer.discountType === 'PERCENT' && offer.discountValue > 100) ctx.addIssue({ code: 'custom', path: ['discountValue'], message: 'A percent discount can be at most 100%' });
  if (offer.kind === 'COUPON') need('code', 'Enter the code players will type');
  if (offer.kind === 'LOYALTY') need('everyN', 'Enter how many bookings earn the reward');
  if (offer.kind === 'NEW_PLAYER') need('firstN', 'Enter how many first bookings get the offer');
  if (offer.kind === 'LONG_BOOKING') need('minHours', 'Enter the hours a booking needs');
  if (offer.kind === 'HAPPY_HOURS') {
    need('startMinute', 'Choose when the hours start');
    need('endMinute', 'Choose when the hours end');
    if (offer.startMinute !== null && offer.endMinute !== null && offer.endMinute <= offer.startMinute) {
      ctx.addIssue({ code: 'custom', path: ['endMinute'], message: 'The end time must be after the start time' });
    }
  }
  if (offer.startsAt && offer.endsAt && new Date(offer.endsAt) <= new Date(offer.startsAt)) {
    ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'The end date must be after the start date' });
  }
});

export const offerIdParams = z.object({ id: z.string().uuid('Invalid offer') });

export const createOfferSchema = z.object({ body: offerInputSchema });
export const updateOfferSchema = z.object({ params: offerIdParams, body: offerInputSchema });
export const offerStatusSchema = z.object({
  params: offerIdParams,
  body: z.object({ action: z.enum(['pause', 'resume', 'end']) }).strict(),
});

export const venueOffersSchema = z.object({ params: z.object({ turfId: z.string().uuid('Invalid venue') }) });

/** The price of a checkout before paying (same items as the order, plus an optional typed code). */
export const quoteSchema = z.object({
  body: z.object({
    turfId: z.string().uuid('Invalid turf ID'),
    items: z.array(bookingItemSchema).min(1, 'Select at least one time slot').max(50, 'A booking can contain at most 50 time slots'),
    code: z.string().trim().max(30, 'That code is too long').optional(),
  }),
});
