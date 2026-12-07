/**
 * Three small moments (design/gate-and-account-moments, round 5): "All set" on the device that
 * changed its password, "Goodbye" after a player deletes their account, and "You're live" once for
 * a new venue when its first courts open for booking. The words and the rules for when they show.
 * The website has the same file (client/src/utils/accountMoments.ts).
 */

/** How the password was changed on this device: in Profile, or with an emailed code. */
export type PasswordVia = 'change' | 'reset';

export const passwordChangedWords = (via: PasswordVia) => ({
  chip: via === 'reset' ? 'New password set' : 'Password changed',
  body: via === 'reset'
    ? 'Your new password is set and you are signed in here. Every other device was signed out.'
    : 'Your new password works from now on. Every other device was signed out; this one stays signed in.',
});

/** A venue is new for this long after it was registered; older venues never get "You're live". */
export const VENUE_NEW_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Slots that count: the next week, like the players' list. */
const WINDOW_MS = 7 * DAY_MS;

type LiveSlot = { startTimeUTC: string; status: string };
type LiveCourt = { status: string; allowHalfCourtBooking?: boolean; slots?: LiveSlot[] };
export type LiveTurf = { id: string; status: string; createdAt?: string; courts?: LiveCourt[] };

/** What "You're live" says: how many courts take bookings and the first slot players can book. */
export type VenueLive = { courts: number; firstSlot: string };

const bookable = (court: LiveCourt, slot: LiveSlot, now: number) => {
  const start = Date.parse(slot.startTimeUTC);
  return start > now && start < now + WINDOW_MS
    && (slot.status === 'AVAILABLE' || (slot.status === 'PARTIALLY_BOOKED' && Boolean(court.allowHalfCourtBooking)));
};

/**
 * A new venue players can book: listed (active), registered in the last VENUE_NEW_DAYS, with at
 * least one active court that has a bookable slot this week. Null otherwise.
 */
export const venueLive = (turf: LiveTurf | null | undefined, now: number): VenueLive | null => {
  if (!turf || turf.status !== 'ACTIVE') return null;
  const created = turf.createdAt ? Date.parse(turf.createdAt) : NaN;
  if (!Number.isFinite(created) || now - created > VENUE_NEW_DAYS * DAY_MS) return null;
  let courts = 0;
  let first = Infinity;
  for (const court of turf.courts || []) {
    if (court.status !== 'ACTIVE') continue;
    const open = (court.slots || []).filter((slot) => bookable(court, slot, now));
    if (!open.length) continue;
    courts += 1;
    for (const slot of open) first = Math.min(first, Date.parse(slot.startTimeUTC));
  }
  return courts ? { courts, firstSlot: new Date(first).toISOString() } : null;
};

/** Remembered on the device once "You're live" has shown for this venue. */
export const venueLiveKey = (turfId: string) => `turfarena.venueLiveShown.${turfId}`;
