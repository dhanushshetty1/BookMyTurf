/**
 * The owner's bookings list: which bookings a view shows, and grouping them by India day.
 * Same rules on the website and the mobile app (client/ and mobile/ src/utils/ownerBookings.ts).
 */
import { toIsoDateKey } from './formatDate';

/** The fields this needs; the owner bookings API returns them. */
export interface OwnerBookingLike {
  id: string;
  bookingStatus: string;
  bookingCode?: string | null;
  isOffline: boolean;
  guestName?: string | null;
  user?: { name?: string | null } | null;
  slot: { startTimeUTC: string; endTimeUTC: string };
}

export type BookingView = 'UPCOMING' | 'TODAY' | 'PAST' | 'CANCELLED' | 'ALL';

export const BOOKING_VIEWS: { value: BookingView; label: string }[] = [
  { value: 'UPCOMING', label: 'Upcoming' },
  { value: 'TODAY', label: 'Today' },
  { value: 'PAST', label: 'Past' },
  { value: 'CANCELLED', label: 'Cancelled' },
  { value: 'ALL', label: 'All' },
];

export const customerName = (booking: OwnerBookingLike) =>
  (booking.isOffline ? booking.guestName : booking.user?.name) || 'Customer';

export const isFinished = (booking: OwnerBookingLike, now: number) => Date.parse(booking.slot.endTimeUTC) <= now;

/** Confirmed and on court right now. */
export const isLive = (booking: OwnerBookingLike, now: number) =>
  booking.bookingStatus === 'CONFIRMED'
  && Date.parse(booking.slot.startTimeUTC) <= now
  && !isFinished(booking, now);

const byStart = (a: OwnerBookingLike, b: OwnerBookingLike) => a.slot.startTimeUTC.localeCompare(b.slot.startTimeUTC);

/** The bookings a view shows, matching the search (customer name or booking code) and the date (YYYY-MM-DD, India). */
export function filterBookings<B extends OwnerBookingLike>(
  bookings: B[],
  { view, search = '', date = '' }: { view: BookingView; search?: string; date?: string },
  now: number,
): B[] {
  const todayKey = toIsoDateKey(new Date(now));
  const term = search.trim().toLowerCase();
  return bookings.filter((booking) => {
    const cancelled = booking.bookingStatus === 'CANCELLED';
    const dayKey = toIsoDateKey(booking.slot.startTimeUTC);
    const inView = view === 'ALL'
      || (view === 'CANCELLED' && cancelled)
      || (view === 'TODAY' && dayKey === todayKey)
      || (view === 'UPCOMING' && !cancelled && !isFinished(booking, now))
      || (view === 'PAST' && !cancelled && isFinished(booking, now));
    if (!inView || (date && dayKey !== date)) return false;
    if (!term) return true;
    return customerName(booking).toLowerCase().includes(term)
      || String(booking.bookingCode || '').toLowerCase().includes(term);
  });
}

/** Bookings grouped by India day: soonest day first for Upcoming and Today, latest first otherwise. Each day runs in start order. */
export function groupByDay<B extends OwnerBookingLike>(bookings: B[], view: BookingView): { date: string; bookings: B[] }[] {
  const days = new Map<string, B[]>();
  for (const booking of [...bookings].sort(byStart)) {
    const key = toIsoDateKey(booking.slot.startTimeUTC);
    days.set(key, [...(days.get(key) || []), booking]);
  }
  const groups = [...days.entries()].map(([date, list]) => ({ date, bookings: list }));
  return view === 'UPCOMING' || view === 'TODAY' ? groups : groups.reverse();
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

/** "Today", "Tomorrow", "Yesterday", or "Mon, 30 Nov" (with the year when it is not this year). */
export function dayLabel(dateKey: string, now: number): string {
  const day = Date.parse(`${dateKey}T00:00:00Z`);
  const today = Date.parse(`${toIsoDateKey(new Date(now))}T00:00:00Z`);
  const diff = Math.round((day - today) / DAY_MS);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const date = new Date(day);
  const year = date.getUTCFullYear() !== new Date(today).getUTCFullYear() ? ` ${date.getUTCFullYear()}` : '';
  return `${WEEKDAYS[date.getUTCDay()]}, ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}${year}`;
}
