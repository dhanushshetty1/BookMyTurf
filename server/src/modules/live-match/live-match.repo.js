import prisma from '../../core/config/db.js';

/** What a viewer needs, plus who scores it. */
const WATCH_SELECT = {
  id: true, clientId: true, code: true, scorerId: true, status: true, version: true,
  state: true, summary: true, updatedAt: true,
};

const SYNC_SELECT = { id: true, code: true, version: true, rev: true, status: true };

export const findByCode = (code) => prisma.liveMatch.findUnique({ where: { code }, select: WATCH_SELECT });

export const findOwn = (scorerId, clientId) =>
  prisma.liveMatch.findUnique({ where: { scorerId_clientId: { scorerId, clientId } }, select: SYNC_SELECT });

export const create = (data) => prisma.liveMatch.create({ data, select: SYNC_SELECT });

export const countForBooking = (scorerId, bookingKey) => prisma.liveMatch.count({ where: { scorerId, bookingKey } });

/** Applies an upload only if the stored version is still `baseVersion`; returns whether it did. */
export const updateIfVersion = async (scorerId, clientId, baseVersion, data) => {
  const { count } = await prisma.liveMatch.updateMany({
    where: { scorerId, clientId, version: baseVersion },
    data: { ...data, version: { increment: 1 } },
  });
  return count === 1;
};

/** The scorer's latest matches, for "continue scoring on this phone". */
export const listOwn = (scorerId, take) => prisma.liveMatch.findMany({
  where: { scorerId },
  orderBy: { updatedAt: 'desc' },
  take,
  select: { clientId: true, code: true, status: true, version: true, summary: true, updatedAt: true },
});

/** The player's confirmed cricket bookings with this key (a booking id or a booking group id). */
export const findCricketBookingSlots = (userId, bookingKey) => prisma.booking.findMany({
  where: {
    userId,
    bookingStatus: 'CONFIRMED',
    court: { type: 'CRICKET' },
    OR: [{ id: bookingKey }, { bookingGroupId: bookingKey }],
  },
  select: { slot: { select: { startTimeUTC: true, endTimeUTC: true } } },
});
