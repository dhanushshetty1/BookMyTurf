// Which game reminders a player should have on their phone, worked out from their bookings.
// Pure (no notification calls), so it is tested in node; `lib/reminders.ts` schedules them.
import { bookingKey } from './bookings';
import { formatTime, istClockTime } from './format';

const HOUR = 3_600_000;
/** "Game at 7:00 PM": this long before the game starts. */
export const BEFORE_GAME_MS = 2 * HOUR;
/** "Play again at 7:00 PM?": this long after the game ends. */
export const AFTER_GAME_MS = 30 * 60_000;
/** Only games this close are scheduled (phones cap scheduled notifications; iOS at 64). */
const HORIZON_MS = 14 * 24 * HOUR;
const MAX_REMINDERS = 40;

/** Identifiers of the reminders this app schedules start with this. */
export const REMINDER_PREFIX = 'game-';

export type ReminderData =
  | { kind: 'game'; bookingKey: string }
  | { kind: 'book-again'; turfId: string; courtId: string; at: string };

export interface PlannedReminder {
  /** Stable per game, so syncing again does not duplicate it. */
  id: string;
  at: number;
  title: string;
  body: string;
  data: ReminderData;
}

const startOf = (b: any) => Date.parse(b?.slot?.startTimeUTC);
const endOf = (b: any) => Date.parse(b?.slot?.endTimeUTC);
const turfIdOf = (b: any): string | undefined => b?.turfId || b?.turf?.id;
const courtIdOf = (b: any): string | undefined => b?.courtId || b?.court?.id;

/**
 * Two reminders per confirmed game (a multi-slot booking is one game):
 * - 2 hours before it starts: "Game at 7:00 PM · Kickoff Arena", with the court and entry pass;
 *   opens the player's bookings (pass, directions). Left out when booked less than 2 hours ahead.
 * - 30 minutes after it ends: "Play again at 7:00 PM?"; opens booking on that court with that
 *   time picked on its next free day (inside the booking window, a week by default). Left out once the
 *   player already has a later game at the same venue.
 * Only games in the next 14 days, soonest first, at most 40 reminders.
 */
export function plannedReminders(bookings: any[], now: number): PlannedReminder[] {
  const games = new Map<string, any[]>();
  for (const b of bookings) {
    if (b?.bookingStatus !== 'CONFIRMED' || !Number.isFinite(startOf(b))) continue;
    const key = bookingKey(b);
    if (!key) continue;
    games.set(key, [...(games.get(key) || []), b]);
  }

  const upcomingStarts = new Map<string, number[]>(); // turf id -> start times of confirmed games
  for (const parts of games.values()) {
    const turfId = turfIdOf(parts[0]);
    if (!turfId) continue;
    upcomingStarts.set(turfId, [...(upcomingStarts.get(turfId) || []), Math.min(...parts.map(startOf))]);
  }

  const out: PlannedReminder[] = [];
  for (const [key, parts] of games) {
    const first = parts.reduce((a, b) => (startOf(b) < startOf(a) ? b : a));
    const start = startOf(first);
    const end = Math.max(...parts.map((b) => (Number.isFinite(endOf(b)) ? endOf(b) : startOf(b) + HOUR)));
    if (end + AFTER_GAME_MS <= now || start - BEFORE_GAME_MS > now + HORIZON_MS) continue;
    const venue = first.turf?.name || 'your turf';
    const court = first.court?.name || '';
    const codes = [...new Set(parts.map((b) => b.bookingCode).filter(Boolean))];
    const time = formatTime(first.slot.startTimeUTC);

    const before = start - BEFORE_GAME_MS;
    if (before > now) {
      out.push({
        id: `${REMINDER_PREFIX}before:${key}`,
        at: before,
        title: `Game at ${time} · ${venue}`,
        body: [court, codes.length === 1 ? `Entry pass ${codes[0]}` : '', 'Tap for directions'].filter(Boolean).join(' · '),
        data: { kind: 'game', bookingKey: key },
      });
    }

    const after = end + AFTER_GAME_MS;
    const turfId = turfIdOf(first);
    const courtId = courtIdOf(first);
    const rebooked = turfId ? (upcomingStarts.get(turfId) || []).some((s) => s > start) : false;
    if (after > now && turfId && courtId && !rebooked) {
      out.push({
        id: `${REMINDER_PREFIX}after:${key}`,
        at: after,
        title: `Play again at ${time}?`,
        body: `Book ${venue}${court ? ` · ${court}` : ''} at ${time} again.`,
        data: { kind: 'book-again', turfId, courtId, at: istClockTime(first.slot.startTimeUTC) },
      });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, MAX_REMINDERS);
}
