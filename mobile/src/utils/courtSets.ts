/**
 * Court sets: a tennis, pickleball or badminton venue's many identical courts, shown and booked together.
 * Each court is still a normal court with its own slots; these helpers group them by time.
 */
import { toIsoDateKey } from './format';
import type { SlotOffer } from '../services/offers';

export type CourtSurface = 'HARD' | 'CLAY' | 'GRASS' | 'SYNTHETIC' | 'WOOD';

export interface CourtSet {
  id: string;
  type: string;
  name: string;
  surface?: CourtSurface | null;
  isIndoor?: boolean;
  pricePerHour: number;
  weekendPricePerHour?: number | null;
}

export const SURFACE_LABELS: Record<CourtSurface, string> = {
  HARD: 'Hard court', CLAY: 'Clay', GRASS: 'Grass', SYNTHETIC: 'Synthetic', WOOD: 'Wooden floor',
};

/** Sports that are listed as court sets (many identical courts). */
export const COURT_SET_SPORTS = ['TENNIS', 'PICKLEBALL', 'BADMINTON'] as const;
export const isCourtSetSport = (type?: string | null) => COURT_SET_SPORTS.includes(type as (typeof COURT_SET_SPORTS)[number]);

/** "Hard court · Outdoor" */
export const courtSetDetails = (set: Pick<CourtSet, 'surface' | 'isIndoor'>) =>
  [set.surface ? SURFACE_LABELS[set.surface] : null, set.isIndoor ? 'Indoor' : 'Outdoor'].filter(Boolean).join(' · ');

/** Natural court order, so "Court 2" comes before "Court 10". */
export const compareCourtNames = (a?: string, b?: string) => String(a || '').localeCompare(String(b || ''), 'en', { numeric: true, sensitivity: 'base' });

export type CourtEntry<C> =
  | { kind: 'set'; key: string; set: CourtSet; courts: C[] }
  | { kind: 'court'; key: string; court: C };

/**
 * Courts as players see them: each set once (where its first court appears), other courts alone.
 * A court whose set is missing from `sets` is shown on its own.
 */
export function groupCourts<C extends { id: string; name?: string; courtSetId?: string | null }>(courts: C[], sets: CourtSet[] = []): CourtEntry<C>[] {
  const setsById = new Map(sets.map((set) => [set.id, set]));
  const entries: CourtEntry<C>[] = [];
  const setEntries = new Map<string, { kind: 'set'; key: string; set: CourtSet; courts: C[] }>();
  for (const court of courts) {
    const set = court.courtSetId ? setsById.get(court.courtSetId) : undefined;
    if (!set) { entries.push({ kind: 'court', key: court.id, court }); continue; }
    let entry = setEntries.get(set.id);
    if (!entry) {
      entry = { kind: 'set', key: `set:${set.id}`, set, courts: [] };
      setEntries.set(set.id, entry);
      entries.push(entry);
    }
    entry.courts.push(court);
  }
  for (const entry of setEntries.values()) entry.courts.sort((a, b) => compareCourtNames(a.name, b.name));
  return entries;
}

type SlotLike = { id: string; startTimeUTC: string; endTimeUTC: string; status: string; price?: number | null; offer?: SlotOffer | null };
type CourtLike = { id: string; name: string; status: string; slots?: SlotLike[] };

export interface SetTime<C extends CourtLike = CourtLike> {
  start: string;
  end: string;
  /** Active courts with a slot at this time. */
  total: number;
  /** Courts free at this time, in court order (not counting what is already in the cart). */
  free: { court: C; slot: SlotLike }[];
}

/** One row per start time on `dateKey` (IST), across the set's active courts. */
export function setTimesForDate<C extends CourtLike>(courts: C[], dateKey: string, now: number, takenSlotIds: Set<string> = new Set()): SetTime<C>[] {
  const byStart = new Map<string, SetTime<C>>();
  for (const court of courts) {
    if (court.status !== 'ACTIVE') continue;
    for (const slot of court.slots || []) {
      if (Date.parse(slot.startTimeUTC) <= now || toIsoDateKey(slot.startTimeUTC) !== dateKey) continue;
      const key = new Date(slot.startTimeUTC).toISOString();
      let row = byStart.get(key);
      if (!row) {
        row = { start: key, end: new Date(slot.endTimeUTC).toISOString(), total: 0, free: [] };
        byStart.set(key, row);
      }
      row.total += 1;
      if (slot.status === 'AVAILABLE' && !takenSlotIds.has(slot.id)) row.free.push({ court, slot });
    }
  }
  const rows = [...byStart.values()].sort((a, b) => a.start.localeCompare(b.start));
  for (const row of rows) row.free.sort((a, b) => compareCourtNames(a.court.name, b.court.name));
  return rows;
}

/** IST dates (YYYY-MM-DD) on which any active court of the set has a future slot, free or not. */
export function setScheduleDates(courts: CourtLike[], now: number): string[] {
  const dates = new Set<string>();
  for (const court of courts) {
    if (court.status !== 'ACTIVE') continue;
    for (const slot of court.slots || []) {
      if (Date.parse(slot.startTimeUTC) > now) dates.add(toIsoDateKey(slot.startTimeUTC));
    }
  }
  return [...dates].sort();
}

/** IST dates (YYYY-MM-DD) on which any active court of the set has a free future slot. */
export function setDates(courts: CourtLike[], now: number): string[] {
  const dates = new Set<string>();
  for (const court of courts) {
    if (court.status !== 'ACTIVE') continue;
    for (const slot of court.slots || []) {
      if (slot.status === 'AVAILABLE' && Date.parse(slot.startTimeUTC) > now) dates.add(toIsoDateKey(slot.startTimeUTC));
    }
  }
  return [...dates].sort();
}

/** One row of the owner's slot board: a start time, and each court's slot at it (null when it has none). */
export interface BoardRow<S extends SlotLike = SlotLike> {
  start: string;
  end: string;
  cells: (S | null)[];
}

/**
 * The owner's slot board for one IST day: one row per start time, one cell per court (in the
 * order given). Paused courts are included so the owner still sees their slots.
 */
export function slotBoard<S extends SlotLike>(courts: { id: string; slots?: S[] }[], dateKey: string): BoardRow<S>[] {
  const rows = new Map<string, BoardRow<S>>();
  courts.forEach((court, index) => {
    for (const slot of court.slots || []) {
      if (toIsoDateKey(slot.startTimeUTC) !== dateKey) continue;
      const key = new Date(slot.startTimeUTC).toISOString();
      let row = rows.get(key);
      if (!row) {
        row = { start: key, end: new Date(slot.endTimeUTC).toISOString(), cells: courts.map(() => null) };
        rows.set(key, row);
      }
      row.cells[index] = slot;
    }
  });
  return [...rows.values()].sort((a, b) => a.start.localeCompare(b.start));
}

/** IST dates (YYYY-MM-DD) on which any of these courts has a slot, in order. */
export function slotBoardDates(courts: { slots?: SlotLike[] }[]): string[] {
  const dates = new Set<string>();
  for (const court of courts) for (const slot of court.slots || []) dates.add(toIsoDateKey(slot.startTimeUTC));
  return [...dates].filter(Boolean).sort();
}
