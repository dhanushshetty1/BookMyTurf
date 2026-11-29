import { z } from 'zod';
import { optionalPhoneSchema } from '../../core/utils/phone.js';

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, 'Invalid time format (HH:MM)');
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD').refine((value) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}, 'Invalid calendar date');
const imageListSchema = z.union([
  z.array(z.string().trim().min(1).max(2000)).max(20),
  z.string().trim().min(1).max(2000),
]).optional();
// 10-digit contact number; spaces/dashes/+91 are normalized away, '' means "not provided".
const contactNumberSchema = optionalPhoneSchema;

// Standard Google Maps share formats: google.<tld>/maps, maps.google.<tld>, goo.gl/maps, maps.app.goo.gl.
const GOOGLE_MAPS_URL = /^https?:\/\/((www\.)?google\.[a-z.]{2,6}\/maps|maps\.google\.[a-z.]{2,6}|goo\.gl\/maps|maps\.app\.goo\.gl)(\/|\?|$)/i;
const googleMapsUrlSchema = z.preprocess(
  (value) => (value === '' ? undefined : value),
  z.string().url().refine((url) => GOOGLE_MAPS_URL.test(url), { message: 'Must be a valid Google Maps link' }).optional(),
);

const nullablePriceSchema = z.preprocess((value) => value === '' ? null : value,
  z.coerce.number().finite().positive().nullable().optional());
const courtUpdateBoolean = z.preprocess((value) => {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return value;
}, z.boolean());

export const createTurfSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Name is required').max(150),
    location: z.string().trim().min(2, 'Location is required').max(250),
    openingTime: timeSchema.optional(),
    closingTime: timeSchema.optional(),
    contactNumber: contactNumberSchema,
    address: z.string().trim().max(500, 'Address must be at most 500 characters').optional(),
    facilities: z.union([z.array(z.string()), z.string()]).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'MAINTENANCE']).optional(),
    googleMapsUrl: googleMapsUrlSchema,
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
    imageUrls: imageListSchema,
    coverIdentifier: z.string().max(500).optional(),
  }).refine(data => {
    if (data.openingTime && data.closingTime) {
      return data.openingTime < data.closingTime;
    }
    return true;
  }, {
    message: "Opening time must be before closing time",
    path: ["closingTime"]
  }),
});

export const updateTurfSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid turf ID') }),
  body: z.object({
    name: z.string().trim().min(2, 'Name is required').max(150).optional(),
    location: z.string().trim().min(2, 'Location is required').max(250).optional(),
    openingTime: timeSchema.optional(),
    closingTime: timeSchema.optional(),
    contactNumber: contactNumberSchema,
    address: z.string().trim().max(500, 'Address must be at most 500 characters').optional(),
    facilities: z.union([z.array(z.string()), z.string()]).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'MAINTENANCE']).optional(),
    existingImages: imageListSchema,
    imageUrls: imageListSchema,
    coverIdentifier: z.string().max(500).optional(),
    googleMapsUrl: googleMapsUrlSchema,
    latitude: z.coerce.number().min(-90).max(90).optional(),
    longitude: z.coerce.number().min(-180).max(180).optional(),
  }).refine(data => {
    if (data.openingTime && data.closingTime) {
      return data.openingTime < data.closingTime;
    }
    return true;
  }, {
    message: "Opening time must be before closing time",
    path: ["closingTime"]
  }),
});

export const createCourtSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid turf ID') }),
  body: z.object({
    name: z.string().trim().min(2).max(100),
    type: z.enum(['TENNIS', 'CRICKET', 'FOOTBALL', 'PICKLEBALL', 'BADMINTON', 'CRICKET_FOOTBALL']),
    pricePerHour: z.coerce.number().finite().positive(),
    weekendPricePerHour: nullablePriceSchema,
    allowHalfCourtBooking: courtUpdateBoolean.optional().default(false),
    halfCourtPricePerHour: nullablePriceSchema,
    halfCourtWeekendPricePerHour: nullablePriceSchema,
    existingImages: imageListSchema,
  }).strict().refine((data) => data.allowHalfCourtBooking || (!data.halfCourtPricePerHour && !data.halfCourtWeekendPricePerHour), {
    message: 'Half-court prices require half-court booking to be enabled',
    path: ['allowHalfCourtBooking'],
  }),
});

export const updateCourtSchema = z.object({
  params: z.object({ courtId: z.string().uuid('Invalid court ID') }),
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    type: z.enum(['TENNIS', 'CRICKET', 'FOOTBALL', 'PICKLEBALL', 'BADMINTON', 'CRICKET_FOOTBALL']).optional(),
    pricePerHour: z.coerce.number().finite().positive().optional(),
    weekendPricePerHour: nullablePriceSchema,
    allowHalfCourtBooking: courtUpdateBoolean.optional(),
    halfCourtPricePerHour: nullablePriceSchema,
    halfCourtWeekendPricePerHour: nullablePriceSchema,
    status: z.enum(['ACTIVE', 'INACTIVE', 'MAINTENANCE']).optional(),
    existingImages: z.union([
      z.array(z.string().max(2000)).max(20),
      z.string().max(2000),
    ]).optional(),
  }).strict().refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one court field to update',
  }),
});

export const addSlotSchema = z.object({
  body: z.object({
    date: isoDateSchema,
    startTime: timeSchema,
    endTime: timeSchema,
  }).refine(data => data.startTime < data.endTime, {
    message: 'End time must be after start time',
    path: ['endTime']
  }),
  params: z.object({
    id: z.string().uuid('Invalid court ID'),
  }),
});

/**
 * Bulk slot generation fields. `extra` adds fields for the court-set version, so a court and
 * a court set always share the same rules.
 */
const bulkSlotBody = (extra = {}) => z.object({
  startDate: isoDateSchema,
  endDate: isoDateSchema,
  daysOfWeek: z.array(z.number().min(0).max(6)),
  startTime: timeSchema,
  endTime: timeSchema,
  durationMinutes: z.coerce.number().int().positive(),
  standardPrice: z.coerce.number().finite().positive().optional(),
  peakPrice: z.coerce.number().finite().positive().optional(),
  peakHourStart: timeSchema.optional(),
  ...extra,
}).refine(data => data.startDate <= data.endDate, {
  message: 'End date must be on or after start date',
  path: ['endDate']
}).refine(data => data.startTime < data.endTime, {
  message: 'End time must be after start time',
  path: ['endTime']
}).superRefine((data, context) => {
  const firstDay = Date.parse(`${data.startDate}T00:00:00Z`);
  const lastDay = Date.parse(`${data.endDate}T00:00:00Z`);
  const dayCount = (lastDay - firstDay) / 86_400_000 + 1;
  const activeDays = Math.min(dayCount, dayCount * new Set(data.daysOfWeek).size / 7 + 1);
  const slotCount = Math.floor((parseInt(data.endTime.slice(0, 2), 10) * 60 + parseInt(data.endTime.slice(3), 10)
    - parseInt(data.startTime.slice(0, 2), 10) * 60 - parseInt(data.startTime.slice(3), 10)) / data.durationMinutes);
  if (dayCount > 90) context.addIssue({ code: 'custom', message: 'Generate slots for at most 90 days at a time', path: ['endDate'] });
  if (slotCount * activeDays > 5000) context.addIssue({ code: 'custom', message: 'This request would generate too many slots; split it into smaller date ranges', path: ['durationMinutes'] });
});

const holidayBody = (extra = {}) => z.object({ date: isoDateSchema, ...extra }).strict();

const bulkBlockBody = (extra = {}) => z.object({
  date: isoDateSchema,
  startTime: timeSchema,
  endTime: timeSchema,
  reason: z.string().trim().max(200).optional(),
  ...extra,
}).strict().refine((data) => data.startTime < data.endTime, {
  message: 'End time must be after start time',
  path: ['endTime'],
});

export const bulkSlotSchema = z.object({
  body: bulkSlotBody(),
  params: z.object({
    id: z.string().uuid('Invalid court ID'),
  }),
});

export const updateSlotStatusSchema = z.object({
  params: z.object({ slotId: z.string().uuid('Invalid slot ID') }),
  body: z.object({ status: z.enum(['AVAILABLE', 'BLOCKED']) }).strict(),
});

export const holidaySchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid court ID') }),
  body: holidayBody(),
});

export const bulkBlockSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid court ID') }),
  body: bulkBlockBody(),
});

/* ---------- Court sets (tennis / pickleball / badminton venues with many identical courts) ---------- */

export const COURT_SET_SPORTS = ['TENNIS', 'PICKLEBALL', 'BADMINTON'];
export const COURT_SURFACES = ['HARD', 'CLAY', 'GRASS', 'SYNTHETIC', 'WOOD'];
export const MAX_COURTS_PER_SET = 30;

const courtSetIdParams = z.object({ setId: z.string().uuid('Invalid court set ID') });
const surfaceSchema = z.preprocess((value) => (value === '' ? null : value), z.enum(COURT_SURFACES).nullable().optional());
/** Act on some courts of the set only (e.g. maintenance on courts 5–8); all courts when left out. */
const courtSubsetSchema = { courtIds: z.array(z.string().uuid('Invalid court ID')).min(1).max(MAX_COURTS_PER_SET).optional() };

export const createCourtSetSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid turf ID') }),
  body: z.object({
    name: z.string().trim().min(2).max(100),
    type: z.enum(COURT_SET_SPORTS),
    courtCount: z.coerce.number().int().min(1).max(MAX_COURTS_PER_SET),
    courtNamePrefix: z.string().trim().min(1).max(40).default('Court'),
    surface: surfaceSchema,
    isIndoor: courtUpdateBoolean.optional().default(false),
    pricePerHour: z.coerce.number().finite().positive(),
    weekendPricePerHour: nullablePriceSchema,
  }).strict(),
});

export const updateCourtSetSchema = z.object({
  params: courtSetIdParams,
  body: z.object({
    name: z.string().trim().min(2).max(100).optional(),
    surface: surfaceSchema,
    isIndoor: courtUpdateBoolean.optional(),
    pricePerHour: z.coerce.number().finite().positive().optional(),
    weekendPricePerHour: nullablePriceSchema,
  }).strict().refine((data) => Object.keys(data).length > 0, {
    message: 'Provide at least one field to update',
  }),
});

export const addCourtsToSetSchema = z.object({
  params: courtSetIdParams,
  body: z.object({ count: z.coerce.number().int().min(1).max(MAX_COURTS_PER_SET) }).strict(),
});

export const courtSetParamsSchema = z.object({ params: courtSetIdParams });

export const courtSetBulkSlotSchema = z.object({ params: courtSetIdParams, body: bulkSlotBody(courtSubsetSchema) });
export const courtSetHolidaySchema = z.object({ params: courtSetIdParams, body: holidayBody(courtSubsetSchema) });
export const courtSetBulkBlockSchema = z.object({ params: courtSetIdParams, body: bulkBlockBody(courtSubsetSchema) });

/** `GET /turfs/:id/availability?date=YYYY-MM-DD` (an India calendar day). */
export const availabilitySchema = z.object({
  params: z.object({ id: z.string().min(1).max(64) }),
  query: z.object({ date: isoDateSchema }),
});

/** `GET /turfs?search=&sport=&limit=&offset=`: all optional. */
export const turfListQuerySchema = z.object({
  query: z.object({
    search: z.string().trim().max(100).optional(),
    sport: z.enum(['TENNIS', 'CRICKET', 'FOOTBALL', 'PICKLEBALL', 'BADMINTON']).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    offset: z.coerce.number().int().min(0).max(100_000).optional(),
  }),
});
