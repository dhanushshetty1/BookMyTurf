/**
 * The owner's day board: every court of the venue across, the day's times down, and what each
 * slot holds (who booked it, a walk-in, checked in, awaiting payment, blocked or open). Built from
 * GET /bookings/owner/day. The website has the same file (client/src/utils/dayBoard.ts).
 */
import { groupCourts, slotBoard, type BoardRow, type CourtSet } from './courtSets';

export type BoardBooking = {
  id: string;
  bookingCode: string | null;
  bookingGroupId: string | null;
  bookingStatus: 'CONFIRMED' | 'PENDING';
  bookingType: 'FULL' | 'HALF';
  isOffline: boolean;
  customerName: string;
  checkedInAt: string | null;
};
export type BoardSlot = { id: string; startTimeUTC: string; endTimeUTC: string; status: string; bookings: BoardBooking[] };
export type BoardCourt = {
  id: string; name: string; type: string; status: string;
  courtSetId: string | null; sharedCourtGroupId: string | null; allowHalfCourtBooking: boolean;
  slots: BoardSlot[];
};
export type BoardTurf = { id: string; name: string; status: string; courtSets: CourtSet[]; courts: BoardCourt[] };
export type OwnerDay = { date: string; turfs: BoardTurf[] };

/** A column: the court, and the set it belongs to (shown above the court name). */
export type BoardColumn = { court: BoardCourt; group: string | null };

/** Courts in the venue's order, a set's courts side by side. */
export const boardColumns = (turf: BoardTurf | null | undefined): BoardColumn[] => groupCourts<BoardCourt>(turf?.courts || [], turf?.courtSets)
  .flatMap((entry): BoardColumn[] => (entry.kind === 'set'
    ? entry.courts.map((court) => ({ court, group: entry.set.name }))
    : [{ court: entry.court, group: null }]));

export const boardRows = (columns: BoardColumn[]): BoardRow<BoardSlot>[] => {
  const courts = columns.map((column) => column.court);
  const day = courts.flatMap((court) => court.slots)[0];
  return day ? slotBoard<BoardSlot>(courts, istKey(day.startTimeUTC)) : [];
};

export type CellKind = 'booked' | 'walkIn' | 'in' | 'paying' | 'linked' | 'blocked' | 'open' | 'past';
export type Cell = {
  kind: CellKind;
  /** The customer's name, or "Open", "Blocked"… */
  title: string;
  /** "Online", "Walk-in", "Checked in", "½ court"… */
  sub: string;
  /** The booking to open on tap (a booked cell). */
  booking: BoardBooking | null;
  /** Bookings sharing the slot (two half courts). */
  others: BoardBooking[];
};

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

/** What a slot shows on the board, from its status and bookings. */
export const boardCell = (slot: BoardSlot, now: number): Cell => {
  const bookings = [...slot.bookings].sort((a, b) => Number(b.bookingStatus === 'CONFIRMED') - Number(a.bookingStatus === 'CONFIRMED'));
  const booking = bookings[0] || null;
  if (booking) {
    const half = booking.bookingType === 'HALF';
    const names = bookings.length > 1 ? bookings.map((b) => firstName(b.customerName)).join(' · ') : booking.customerName;
    if (booking.bookingStatus === 'PENDING') return { kind: 'paying', title: names, sub: 'Awaiting payment', booking, others: bookings.slice(1) };
    const kind: CellKind = booking.checkedInAt ? 'in' : booking.isOffline ? 'walkIn' : 'booked';
    const sub = [booking.checkedInAt ? 'Checked in' : booking.isOffline ? 'Walk-in' : 'Online', half && bookings.length === 1 ? '½ court' : null].filter(Boolean).join(' · ');
    return { kind, title: names, sub, booking, others: bookings.slice(1) };
  }
  // Booked with no booking on this court: the linked court (same ground) has the game.
  if (slot.status === 'BOOKED' || slot.status === 'PARTIALLY_BOOKED') return { kind: 'linked', title: 'In use', sub: 'Linked court', booking: null, others: [] };
  if (slot.status === 'BLOCKED') return { kind: 'blocked', title: 'Blocked', sub: '', booking: null, others: [] };
  if (Date.parse(slot.startTimeUTC) <= now) return { kind: 'past', title: '–', sub: '', booking: null, others: [] };
  return { kind: 'open', title: 'Open', sub: '', booking: null, others: [] };
};

/** The day's games (a multi-slot booking counts once) and how many have checked in. */
export const boardSummary = (columns: BoardColumn[]) => {
  const games = new Map<string, boolean>();
  for (const { court } of columns) {
    for (const slot of court.slots) {
      for (const b of slot.bookings) {
        if (b.bookingStatus !== 'CONFIRMED') continue;
        const key = b.bookingGroupId || b.id;
        games.set(key, games.get(key) || Boolean(b.checkedInAt));
      }
    }
  }
  return { games: games.size, checkedIn: [...games.values()].filter(Boolean).length };
};

/** The row playing right now (start ≤ now < end), or -1. */
export const nowRow = (rows: BoardRow<BoardSlot>[], now: number) => rows.findIndex((row) => Date.parse(row.start) <= now && now < Date.parse(row.end));

/** The India date (YYYY-MM-DD) of an instant. */
export const istKey = (instant: string | number | Date) => new Date(new Date(instant).getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** `key` moved by `days` (YYYY-MM-DD). */
export const addDays = (key: string, days: number) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** The dates on the strip: yesterday, today and the next 12 days. */
export const boardDates = (todayKey: string) => Array.from({ length: 14 }, (_, i) => addDays(todayKey, i - 1));
