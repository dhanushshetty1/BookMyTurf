import prisma from '../../core/config/db.js';
import { bookingWindowEnd, endOfIstDay } from '../../core/utils/booking-window.js';

/** Open slots sent per court in the list: enough for "starting soon" and the first bookable date. */
const LIST_NEXT_SLOTS = 6;
const BOOKABLE = ['AVAILABLE', 'PARTIALLY_BOOKED'];
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
export { bookingWindowDays, bookingWindowEnd, endOfIstDay } from '../../core/utils/booking-window.js';

/** Court sets as the apps show them; each court carries its courtSetId. */
const COURT_SET_FIELDS = {
  select: { id: true, type: true, name: true, surface: true, isIndoor: true, pricePerHour: true, weekendPricePerHour: true },
  orderBy: { createdAt: 'asc' },
};

/**
 * Active turfs (by name; filtered by `search` / `sport`, paged with `limit` / `offset`, at
 * most MAX_LIST_TURFS) with their active courts. Each court carries `openSlotCount` (bookable slots in
 * the booking window, today and the next 6 days), `openSlotsToday` (bookable slots left today, India time), both counted in
 * the database, and only its next few open slots, so the list stays small however many slots
 * owners generate.
 */
/** Most venues one list request returns, so the response stays bounded however many there are. */
export const MAX_LIST_TURFS = 500;

/** Which listed venues match: by name, area or court name (`search`) and by court sport. */
const listWhere = ({ search, sport }) => {
  const q = search?.trim();
  return {
    status: 'ACTIVE',
    ...(sport ? { courts: { some: { status: 'ACTIVE', type: sport } } } : {}),
    ...(q ? {
      OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { location: { contains: q, mode: 'insensitive' } },
        { courts: { some: { status: 'ACTIVE', name: { contains: q, mode: 'insensitive' } } } },
      ],
    } : {}),
  };
};

/** How many venues match the list filters. */
export const countListedTurfs = (filters = {}) => prisma.turf.count({ where: listWhere(filters) });

export const findAllTurfs = async ({ search, sport, limit = MAX_LIST_TURFS, offset = 0 } = {}) => {
  const now = new Date();
  const upcoming = { startTimeUTC: { gt: now, lt: bookingWindowEnd(now) }, status: { in: BOOKABLE } };
  const turfs = await prisma.turf.findMany({
    where: listWhere({ search, sport }),
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
    take: Math.min(limit, MAX_LIST_TURFS),
    skip: offset,
    include: {
      courtSets: COURT_SET_FIELDS,
      courts: {
        where: { status: 'ACTIVE' },
        include: {
          slots: {
            where: upcoming,
            select: { id: true, startTimeUTC: true, endTimeUTC: true, status: true, price: true },
            orderBy: { startTimeUTC: 'asc' },
            take: LIST_NEXT_SLOTS,
          },
        },
      },
    },
  });

  const courts = turfs.flatMap((turf) => turf.courts);
  if (!courts.length) return turfs;
  const counts = await prisma.slot.groupBy({
    by: ['courtId', 'status'],
    where: { ...upcoming, courtId: { in: courts.map((court) => court.id) } },
    _count: { _all: true },
  });
  const today = await prisma.slot.groupBy({
    by: ['courtId', 'status'],
    where: { ...upcoming, startTimeUTC: { gt: now, lte: endOfIstDay(now) }, courtId: { in: courts.map((court) => court.id) } },
    _count: { _all: true },
  });
  const countIn = (rows, courtId, status) => rows.find((c) => c.courtId === courtId && c.status === status)?._count._all || 0;
  // Same rule as the apps: a partly booked slot is only bookable when half-court booking is allowed.
  const open = (rows, court) => countIn(rows, court.id, 'AVAILABLE') + (court.allowHalfCourtBooking ? countIn(rows, court.id, 'PARTIALLY_BOOKED') : 0);
  for (const court of courts) {
    court.openSlotCount = open(counts, court);
    court.openSlotsToday = open(today, court);
  }
  return turfs;
};

/** The slot fields the apps use; the rest (audit times, capacity links, block reasons) stays on the server. */
const PUBLIC_SLOT_FIELDS = { id: true, startTimeUTC: true, endTimeUTC: true, status: true, price: true };

/** One turf for players: its active courts with their slots in the booking window (a week). */
export const findPublicTurfById = async (id, now = new Date()) => {
  return await prisma.turf.findUnique({
    where: { id, status: 'ACTIVE' },
    include: {
      courtSets: COURT_SET_FIELDS,
      courts: {
        where: { status: 'ACTIVE' },
        include: {
          slots: {
            where: { startTimeUTC: { gt: now, lt: bookingWindowEnd(now) } },
            select: PUBLIC_SLOT_FIELDS,
            orderBy: { startTimeUTC: 'asc' },
          },
        },
      },
    },
  });
};

/**
 * One India day of a turf's future slots, per active court: what the booking screen refreshes
 * while it is open (a few KB), instead of the whole turf. Days past the booking window come
 * back empty. Null when the turf is not listed.
 */
export const findTurfDayAvailability = async (id, istDate, now = new Date()) => {
  const dayStart = new Date(Date.parse(`${istDate}T00:00:00Z`) - IST_OFFSET_MS);
  const windowEnd = bookingWindowEnd(now);
  const dayEnd = new Date(Math.min(dayStart.getTime() + DAY_MS, windowEnd.getTime()));
  const from = dayStart > now ? dayStart : now;
  const turf = await prisma.turf.findUnique({
    where: { id, status: 'ACTIVE' },
    select: {
      courts: {
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          // For the happy-hours prices on the slot grid (the same amounts as checkout).
          type: true, pricePerHour: true, weekendPricePerHour: true, halfCourtPricePerHour: true,
          halfCourtWeekendPricePerHour: true, allowHalfCourtBooking: true,
          slots: {
            where: { startTimeUTC: { gt: from, lt: dayEnd } },
            select: PUBLIC_SLOT_FIELDS,
            orderBy: { startTimeUTC: 'asc' },
          },
        },
      },
    },
  });
  return turf ? { date: istDate, courts: turf.courts } : null;
};

export const findTurfById = async (id) => {
  return await prisma.turf.findUnique({
    where: { id },
    include: {
      courts: {
        include: {
          slots: {
            where: { startTimeUTC: { gt: new Date() } }
          }
        }
      }
    }
  });
};

/** How far ahead the owner screens show slots (one "generate slots" run covers up to 90 days). */
export const OWNER_SLOT_DAYS_AHEAD = 90;
/** How far back the owner screens show slots. */
const OWNER_SLOT_DAYS_BACK = 30;

/** The owner's turfs with their courts and the courts' slots from 30 days ago to 90 days ahead. */
export const findTurfsByOwner = async (ownerId, now = new Date()) => {
  const from = new Date(now.getTime() - OWNER_SLOT_DAYS_BACK * DAY_MS);
  const until = new Date(now.getTime() + OWNER_SLOT_DAYS_AHEAD * DAY_MS);
  return await prisma.turf.findMany({
    where: { ownerId },
    include: {
      courtSets: COURT_SET_FIELDS,
      courts: {
        include: {
          slots: {
            where: { startTimeUTC: { gt: from, lt: until } },
            orderBy: { startTimeUTC: 'asc' },
          },
        },
      },
    },
  });
};

/** A court with its turf (for ownership checks); its slots are not needed by any caller. */
export const findCourtById = async (id) => {
  return await prisma.court.findUnique({
    where: { id },
    include: { turf: true },
  });
};

export const createCourt = async (courtData) => {
  return await prisma.court.create({ data: courtData });
};
