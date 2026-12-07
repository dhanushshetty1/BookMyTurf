// Gate check-in: the venue scans (or types) the entry pass a player shows, and the booking is
// marked as arrived. The player's open pass sees it and turns into "You're in".
import prisma from '../../core/config/db.js';
import { httpError } from '../../core/utils/http-error.js';
import { istDateKey } from '../../core/utils/booking-window.js';

/** Check-in opens this long before the first slot of the visit. */
export const CHECK_IN_OPENS_MINUTES = 60;

/** What the QR on a pass holds: "turfarena:entry:145204". Owners may also type the bare code. */
export const ENTRY_QR_PREFIX = 'turfarena:entry:';

/** The entry code in what was scanned or typed (prefix, spaces and case ignored). */
export const entryCodeFrom = (raw) => {
  const text = String(raw || '').trim();
  const code = text.toLowerCase().startsWith(ENTRY_QR_PREFIX) ? text.slice(ENTRY_QR_PREFIX.length) : text;
  return code.replace(/\s+/g, '').toUpperCase();
};

const when = (instant) => new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true,
}).format(instant);

/**
 * Which of a pass's bookings this visit covers, or why none can be checked in now. A pass (one
 * code) may hold several slots, even on other days: the visit is the slots of the same India day
 * that haven't ended, once check-in has opened for the first of them. `early` lets the venue in
 * before check-in opens (the owner's "Allow early entry"), on the game's own India day only.
 *
 * When it can't, `reason` says why for the gate screens: CANCELLED, NOT_PAID, FINISHED or
 * TOO_EARLY (with `opensAt` and the booking it found), and `problem` says it in words.
 */
export const visitFor = (bookings, now = new Date(), { early = false } = {}) => {
  const standing = bookings.filter((b) => b.bookingStatus === 'CONFIRMED');
  if (!standing.length) {
    const cancelled = bookings.find((b) => b.bookingStatus === 'CANCELLED');
    return cancelled
      ? { reason: 'CANCELLED', problem: 'This booking was cancelled.', booking: cancelled }
      : { reason: 'NOT_PAID', problem: 'This booking is not paid yet.', booking: bookings[0] };
  }
  const notOver = standing.filter((b) => b.slot.endTimeUTC > now).sort((a, b) => a.slot.startTimeUTC - b.slot.startTimeUTC);
  if (!notOver.length) return { reason: 'FINISHED', problem: 'This game has already finished.', booking: standing[standing.length - 1] };
  const first = notOver[0];
  const opensAt = new Date(first.slot.startTimeUTC.getTime() - CHECK_IN_OPENS_MINUTES * 60_000);
  const day = istDateKey(first.slot.startTimeUTC);
  if (now < opensAt && !(early && istDateKey(now) === day)) {
    return {
      reason: 'TOO_EARLY',
      problem: `This pass is for ${when(first.slot.startTimeUTC)}. Check-in opens ${CHECK_IN_OPENS_MINUTES} minutes before.`,
      booking: first,
      opensAt,
      // Early entry is offered only on the day of the game.
      canAllowEarly: istDateKey(now) === day,
    };
  }
  return { visit: notOver.filter((b) => istDateKey(b.slot.startTimeUTC) === day) };
};

/** A refusal the gate screens can show: the words, a reason code and what was found. */
const gateRefusal = (status, message, reason, details = {}) => Object.assign(httpError(status, message), { publicCode: reason, publicDetails: details });

/** What the gate screens show about a booking (who, which courts, when). */
const passSummary = (bookings) => {
  const first = bookings[0];
  return {
    name: first.user?.name || first.guestName || 'Player',
    turfName: first.turf.name,
    courts: [...new Set(bookings.map((b) => b.court.name))],
    bookingType: first.bookingType,
    isOffline: first.isOffline,
    startTimeUTC: first.slot.startTimeUTC,
    endTimeUTC: new Date(Math.max(...bookings.map((b) => b.slot.endTimeUTC.getTime()))),
  };
};

const PASS_INCLUDE = {
  slot: { select: { startTimeUTC: true, endTimeUTC: true } },
  court: { select: { name: true } },
  turf: { select: { name: true } },
  user: { select: { name: true } },
};

/** The bookings with this code at the owner's venues (all venues for admins). */
const passBookings = async (rawCode, ownerId) => {
  const code = entryCodeFrom(rawCode);
  if (!code) throw gateRefusal(400, 'Enter or scan an entry code.', 'NO_CODE');
  const bookings = await prisma.booking.findMany({
    where: { bookingCode: code, ...(ownerId ? { turf: { ownerId } } : {}) },
    include: PASS_INCLUDE,
  });
  if (!bookings.length) {
    // Say when the pass is real but for someone else's venue (never which one).
    const elsewhere = ownerId ? await prisma.booking.count({ where: { bookingCode: code } }) : 0;
    throw elsewhere
      ? gateRefusal(404, 'This pass is for another venue.', 'OTHER_VENUE', { code })
      : gateRefusal(404, 'No booking at your venue has this code.', 'NOT_FOUND', { code });
  }
  return { code, bookings };
};

/**
 * The venue checks a pass in. `ownerId` limits it to that owner's venues (admins pass null).
 * Checking in twice is fine: the answer says when it first happened. A refusal carries a reason
 * code and details (see visitFor) for the gate screens.
 */
export const checkInByCode = async (rawCode, ownerId, now = new Date(), { early = false } = {}) => {
  const { code, bookings } = await passBookings(rawCode, ownerId);
  const found = visitFor(bookings, now, { early });
  if (found.problem) {
    const b = found.booking;
    throw gateRefusal(409, found.problem, found.reason, {
      code,
      ...passSummary([b]),
      ...(found.reason === 'CANCELLED' ? { cancelledBy: b.cancelledBy || null } : {}),
      ...(found.reason === 'TOO_EARLY' ? { opensAt: found.opensAt, canAllowEarly: found.canAllowEarly } : {}),
    });
  }
  const { visit } = found;

  const earlier = visit.map((b) => b.checkedInAt).filter(Boolean).sort((a, b) => a - b)[0] || null;
  const fresh = visit.filter((b) => !b.checkedInAt).map((b) => b.id);
  if (fresh.length) await prisma.booking.updateMany({ where: { id: { in: fresh }, checkedInAt: null }, data: { checkedInAt: now } });

  return {
    code,
    alreadyCheckedIn: fresh.length === 0,
    checkedInAt: earlier || now,
    ...passSummary(visit),
  };
};

/**
 * The venue takes back a check-in (scanned the wrong pass): this visit's bookings are marked as
 * not arrived again. Returns how many were changed.
 */
export const undoCheckIn = async (rawCode, ownerId, now = new Date()) => {
  const { code, bookings } = await passBookings(rawCode, ownerId);
  const { visit, problem } = visitFor(bookings, now, { early: true });
  if (problem) throw httpError(409, problem);
  const { count } = await prisma.booking.updateMany({ where: { id: { in: visit.map((b) => b.id) }, checkedInAt: { not: null } }, data: { checkedInAt: null } });
  return { code, undone: count };
};

/** When the player's own booking (any slot of its pass) was checked in, or null. Polled while the pass is open. */
export const checkInStatus = async (bookingId, userId) => {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { userId: true, bookingCode: true, checkedInAt: true } });
  if (!booking || booking.userId !== userId) throw httpError(404, 'Booking not found');
  if (booking.checkedInAt || !booking.bookingCode) return { checkedInAt: booking.checkedInAt };
  const other = await prisma.booking.findFirst({
    where: { userId, bookingCode: booking.bookingCode, checkedInAt: { not: null } },
    select: { checkedInAt: true },
    orderBy: { checkedInAt: 'desc' },
  });
  return { checkedInAt: other?.checkedInAt || null };
};
