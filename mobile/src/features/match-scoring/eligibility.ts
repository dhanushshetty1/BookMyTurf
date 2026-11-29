// Which bookings can be scored, and when.
import type { MatchBookingInfo } from './types';

/** Scoring opens this long before a slot starts and stays open this long after it ends. */
export const MATCH_WINDOW_MINUTES = 30;
const WINDOW_MS = MATCH_WINDOW_MINUTES * 60 * 1000;

export interface ScorableBooking extends MatchBookingInfo {
  /** Each booked slot, so a gap between two slots is not counted as open. */
  slots: { start: number; end: number }[];
}

type BookingLike = {
  id?: string;
  bookingGroupId?: string | null;
  bookingStatus?: string;
  turf?: { name?: string } | null;
  court?: { name?: string; type?: string } | null;
  slot?: { startTimeUTC?: string; endTimeUTC?: string } | null;
};

/** Confirmed cricket bookings, one entry per booking (a multi-slot booking is one entry). */
export function scorableBookings(bookings: BookingLike[]): ScorableBooking[] {
  const byKey = new Map<string, ScorableBooking>();
  for (const b of bookings) {
    if (b.bookingStatus !== 'CONFIRMED' || b.court?.type !== 'CRICKET' || !b.id) continue;
    const start = Date.parse(b.slot?.startTimeUTC || '');
    const end = Date.parse(b.slot?.endTimeUTC || '');
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    const key = b.bookingGroupId || b.id;
    const entry = byKey.get(key) || {
      key,
      turfName: b.turf?.name || 'Turf',
      courtName: b.court?.name || 'Cricket',
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(end).toISOString(),
      slots: [],
    };
    entry.slots.push({ start, end });
    entry.startsAt = new Date(Math.min(Date.parse(entry.startsAt), start)).toISOString();
    entry.endsAt = new Date(Math.max(Date.parse(entry.endsAt), end)).toISOString();
    byKey.set(key, entry);
  }
  return [...byKey.values()].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
}

/** Open from 30 minutes before any booked slot until 30 minutes after it. */
export const isScoringOpen = (booking: ScorableBooking, now = Date.now()) =>
  booking.slots.some(({ start, end }) => now >= start - WINDOW_MS && now <= end + WINDOW_MS);

/** Bookings that can be scored right now. */
export const openForScoring = (bookings: BookingLike[], now = Date.now()) =>
  scorableBookings(bookings).filter((b) => isScoringOpen(b, now));
