// Small pieces the chat tools share.
import { z } from 'zod';

export const PLAYER = ['USER'];
export const OWNER = ['OWNER'];
export const ADMINS = ['ADMIN', 'SUPER_ADMIN'];
export const EVERYONE = [...PLAYER, ...OWNER, ...ADMINS];

export const SPORTS = ['CRICKET', 'FOOTBALL', 'TENNIS', 'PICKLEBALL', 'BADMINTON'];
export const sport = z.enum(SPORTS).describe('Sport, in capitals.');
export const id = (what) => z.string().uuid(`Not a valid ${what} id`).describe(`The ${what} id from an earlier lookup.`);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD').describe('A date in India time, YYYY-MM-DD.');
export const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use 24-hour HH:MM').describe('A time of day in India time, 24-hour HH:MM.');
export const searchText = z.string().trim().min(1).max(80);

/** Money as a plain number of rupees, two decimals at most. */
export const rupees = (value) => Math.round(Number(value || 0) * 100) / 100;

/** "Football" from "FOOTBALL". */
export const sportName = (type) => (type ? type.charAt(0) + type.slice(1).toLowerCase() : null);

/** "Court 1 (Football)", or just "Cricket" when the court is already named after its sport. */
export const courtLabel = (name, type) => {
  const s = sportName(type);
  if (!s) return name;
  return String(name || '').toLowerCase().includes(s.toLowerCase()) ? name : `${name} (${s})`;
};

/** At most `n` items, and whether more were left out. */
export const firstN = (items, n) => ({ items: items.slice(0, n), more: Math.max(0, items.length - n) });

/** Rows that are one game (a multi-slot checkout) share a booking group. */
export const gameKey = (booking) => booking.bookingGroupId || booking.id;
