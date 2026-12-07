import prisma from '../../core/config/db.js';
import { endOfIstDay } from '../../core/utils/booking-window.js';
import { ownerValue } from '../offer/offer.rules.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const IST_OFFSET_MS = 330 * 60 * 1000;
const WEEK_DAYS = 7;

/** The India calendar date (YYYY-MM-DD) of a UTC instant. */
const istDateKey = (instant) => new Date(new Date(instant).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** Bookings that are one game (a multi-slot checkout) share a booking group. */
const gameKey = (booking) => booking.bookingGroupId || booking.id;

const roundMoney = (value) => Math.round(value * 100) / 100;

/**
 * Today's games at the owner's turfs, merged per booking group, in start order.
 * Clients work out "playing now" / "up next" / "finished" with their own clock.
 */
const buildSchedule = (bookings) => {
  const games = new Map();
  for (const booking of bookings) {
    const key = gameKey(booking);
    const start = booking.slot.startTimeUTC;
    const end = booking.slot.endTimeUTC;
    const game = games.get(key);
    if (!game) {
      games.set(key, {
        id: booking.id,
        bookingCode: booking.bookingCode,
        customerName: (booking.isOffline ? booking.guestName : booking.user?.name) || 'Customer',
        isOffline: booking.isOffline,
        bookingType: booking.bookingType,
        turfName: booking.turf?.name || null,
        courts: [booking.court?.name].filter(Boolean),
        startTimeUTC: start,
        endTimeUTC: end,
        totalAmount: ownerValue(booking),
        slotCount: 1,
        // When the pass was checked in at the gate (any slot of the game), or null.
        checkedInAt: booking.checkedInAt || null,
      });
      continue;
    }
    if (booking.court?.name && !game.courts.includes(booking.court.name)) game.courts.push(booking.court.name);
    if (start < game.startTimeUTC) game.startTimeUTC = start;
    if (end > game.endTimeUTC) game.endTimeUTC = end;
    game.totalAmount += ownerValue(booking);
    game.slotCount += 1;
    if (booking.checkedInAt && (!game.checkedInAt || booking.checkedInAt < game.checkedInAt)) game.checkedInAt = booking.checkedInAt;
  }
  return [...games.values()]
    .map((game) => ({ ...game, totalAmount: roundMoney(game.totalAmount) }))
    .sort((a, b) => a.startTimeUTC - b.startTimeUTC);
};

/**
 * The owner dashboard's "Today" view: today's games and earnings, and this week's earnings.
 * Walk-in and online bookings count together. Money is counted by game date (when the slot is
 * played), confirmed bookings only, with platform-paid offer discounts added back.
 */
export const findOwnerOverview = async (ownerId, now = new Date()) => {
  const dayEnd = endOfIstDay(now);
  const dayStart = new Date(dayEnd.getTime() - DAY_MS);
  const weekStart = new Date(dayEnd.getTime() - WEEK_DAYS * DAY_MS);
  const atOwnersTurfs = { turf: { ownerId }, bookingStatus: 'CONFIRMED' };

  const [todayBookings, week] = await Promise.all([
    prisma.booking.findMany({
      where: { ...atOwnersTurfs, slot: { startTimeUTC: { gte: dayStart, lt: dayEnd } } },
      select: {
        id: true, bookingCode: true, bookingGroupId: true, bookingType: true, totalAmount: true, discountAmount: true, discountFundedBy: true,
        isOffline: true, guestName: true, checkedInAt: true,
        turf: { select: { name: true } },
        court: { select: { name: true } },
        slot: { select: { startTimeUTC: true, endTimeUTC: true } },
        user: { select: { name: true } },
      },
    }),
    prisma.booking.findMany({
      where: { ...atOwnersTurfs, slot: { startTimeUTC: { gte: weekStart, lt: dayEnd } } },
      select: { id: true, bookingGroupId: true, totalAmount: true, discountAmount: true, discountFundedBy: true },
    }),
  ]);

  // What the venue earns: a discount the platform paid for still counts for the owner.
  const total = (bookings) => roundMoney(bookings.reduce((sum, booking) => sum + ownerValue(booking), 0));
  const games = (bookings) => new Set(bookings.map(gameKey)).size;

  return {
    date: istDateKey(now),
    today: { games: games(todayBookings), revenue: total(todayBookings) },
    week: { games: games(week), revenue: total(week) },
    schedule: buildSchedule(todayBookings),
  };
};

/** A booking as the day board shows it: who, how it was booked, and whether they're in. */
const boardBooking = (booking) => ({
  id: booking.id,
  bookingCode: booking.bookingCode,
  bookingGroupId: booking.bookingGroupId,
  bookingStatus: booking.bookingStatus,
  bookingType: booking.bookingType,
  isOffline: booking.isOffline,
  customerName: (booking.isOffline ? booking.guestName : booking.user?.name) || 'Customer',
  checkedInAt: booking.checkedInAt || null,
});

/**
 * The owner's day board: every court at the owner's venues with its slots on one India day
 * (`date`, YYYY-MM-DD; today by default), and each slot's standing bookings (confirmed, or
 * awaiting payment). Paused courts are included so their slots still show. No phone numbers:
 * the Bookings list keeps those behind a reveal.
 */
export const findOwnerDay = async (ownerId, date, now = new Date()) => {
  const dateKey = date || istDateKey(now);
  const dayStart = new Date(Date.parse(`${dateKey}T00:00:00Z`) - IST_OFFSET_MS);
  const dayEnd = new Date(dayStart.getTime() + DAY_MS);
  const turfs = await prisma.turf.findMany({
    where: { ownerId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, name: true, status: true,
      courtSets: { select: { id: true, type: true, name: true, pricePerHour: true }, orderBy: { createdAt: 'asc' } },
      courts: {
        orderBy: { createdAt: 'asc' },
        select: {
          id: true, name: true, type: true, status: true, courtSetId: true, sharedCourtGroupId: true, allowHalfCourtBooking: true,
          slots: {
            where: { startTimeUTC: { gte: dayStart, lt: dayEnd } },
            orderBy: { startTimeUTC: 'asc' },
            select: {
              id: true, startTimeUTC: true, endTimeUTC: true, status: true,
              bookings: {
                where: { bookingStatus: { in: ['CONFIRMED', 'PENDING'] } },
                orderBy: { createdAt: 'asc' },
                select: {
                  id: true, bookingCode: true, bookingGroupId: true, bookingStatus: true, bookingType: true,
                  isOffline: true, guestName: true, checkedInAt: true, user: { select: { name: true } },
                },
              },
            },
          },
        },
      },
    },
  });
  return {
    date: dateKey,
    turfs: turfs.map((turf) => ({
      ...turf,
      courts: turf.courts.map((court) => ({
        ...court,
        slots: court.slots.map((slot) => ({ ...slot, bookings: slot.bookings.map(boardBooking) })),
      })),
    })),
  };
};
