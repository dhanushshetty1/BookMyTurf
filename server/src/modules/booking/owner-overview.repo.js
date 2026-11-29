import prisma from '../../core/config/db.js';
import { endOfIstDay } from '../../core/utils/booking-window.js';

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
        totalAmount: booking.totalAmount,
        slotCount: 1,
      });
      continue;
    }
    if (booking.court?.name && !game.courts.includes(booking.court.name)) game.courts.push(booking.court.name);
    if (start < game.startTimeUTC) game.startTimeUTC = start;
    if (end > game.endTimeUTC) game.endTimeUTC = end;
    game.totalAmount += booking.totalAmount;
    game.slotCount += 1;
  }
  return [...games.values()]
    .map((game) => ({ ...game, totalAmount: roundMoney(game.totalAmount) }))
    .sort((a, b) => a.startTimeUTC - b.startTimeUTC);
};

/**
 * The owner dashboard's "Today" view: today's games and earnings, and this week's earnings.
 * Walk-in and online bookings count together. Money is counted by game date (when the slot is
 * played), confirmed bookings only.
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
        id: true, bookingCode: true, bookingGroupId: true, bookingType: true, totalAmount: true,
        isOffline: true, guestName: true,
        turf: { select: { name: true } },
        court: { select: { name: true } },
        slot: { select: { startTimeUTC: true, endTimeUTC: true } },
        user: { select: { name: true } },
      },
    }),
    prisma.booking.findMany({
      where: { ...atOwnersTurfs, slot: { startTimeUTC: { gte: weekStart, lt: dayEnd } } },
      select: { id: true, bookingGroupId: true, totalAmount: true },
    }),
  ]);

  const total = (bookings) => roundMoney(bookings.reduce((sum, booking) => sum + booking.totalAmount, 0));
  const games = (bookings) => new Set(bookings.map(gameKey)).size;

  return {
    date: istDateKey(now),
    today: { games: games(todayBookings), revenue: total(todayBookings) },
    week: { games: games(week), revenue: total(week) },
    schedule: buildSchedule(todayBookings),
  };
};
