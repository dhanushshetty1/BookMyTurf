// Parts of the day for slot pickers: Morning · Afternoon · Evening tabs (player booking,
// court sets and the owner's slot manager all split times the same way).

export type SlotPeriod = 'morning' | 'afternoon' | 'evening';

export const SLOT_PERIODS: readonly { key: SlotPeriod; label: string }[] = [
  { key: 'morning', label: 'Morning' },
  { key: 'afternoon', label: 'Afternoon' },
  { key: 'evening', label: 'Evening' },
];

/** Part of the day for an hour (0–23, venue time): before 12, 12 to 5 PM, from 5 PM. */
export const periodOfHour = (hour: number): SlotPeriod => (hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening');

/** Items split by part of the day, keeping their order. */
export function splitByPeriod<T>(items: readonly T[], hourOf: (item: T) => number): Record<SlotPeriod, T[]> {
  const groups: Record<SlotPeriod, T[]> = { morning: [], afternoon: [], evening: [] };
  items.forEach((item) => groups[periodOfHour(hourOf(item))].push(item));
  return groups;
}

/**
 * The tab to show: the one the player picked (for the date they picked it on), else the part
 * of the day they usually play (`preferred`) when it has an open time, else the first part of
 * the day with an open time, else the first with any time.
 */
export function activePeriod<T>(
  groups: Record<SlotPeriod, T[]>,
  isOpen: (item: T) => boolean,
  picked?: SlotPeriod | null,
  preferred?: SlotPeriod | null,
): SlotPeriod {
  if (picked) return picked;
  if (preferred && groups[preferred].some(isOpen)) return preferred;
  const keys = SLOT_PERIODS.map((p) => p.key);
  return keys.find((k) => groups[k].some(isOpen)) ?? keys.find((k) => groups[k].length > 0) ?? 'morning';
}

export type PeriodCounts = Record<SlotPeriod, { open: number; total: number }>;

export interface PeriodView<T> {
  /** The tab to show (see `activePeriod`). */
  period: SlotPeriod;
  /** "Morning" */
  label: string;
  /** The items in that tab, in order. */
  items: T[];
  /** Open and total items per tab, for the tab subtitles. */
  counts: PeriodCounts;
}

/** Everything a Morning / Afternoon / Evening picker shows for a day's items. */
export function periodView<T>(
  items: readonly T[],
  hourOf: (item: T) => number,
  isOpen: (item: T) => boolean,
  picked?: SlotPeriod | null,
  preferred?: SlotPeriod | null,
): PeriodView<T> {
  const groups = splitByPeriod(items, hourOf);
  const period = activePeriod(groups, isOpen, picked, preferred);
  const counts = Object.fromEntries(SLOT_PERIODS.map(({ key }) => [key, { open: groups[key].filter(isOpen).length, total: groups[key].length }])) as PeriodCounts;
  return { period, label: SLOT_PERIODS.find((p) => p.key === period)!.label, items: groups[period], counts };
}

/**
 * The part of the day a player usually plays, from the start hours of their games: the most
 * common one, once they have played at least twice and one part of the day clearly leads.
 */
export function usualPeriod(hours: readonly number[]): SlotPeriod | null {
  const counts: Record<SlotPeriod, number> = { morning: 0, afternoon: 0, evening: 0 };
  const valid = hours.filter((h) => Number.isFinite(h));
  if (valid.length < 2) return null;
  valid.forEach((h) => { counts[periodOfHour(h)] += 1; });
  const [first, second] = SLOT_PERIODS.map((p) => p.key).sort((a, b) => counts[b] - counts[a]);
  return counts[first] > counts[second] ? first : null;
}

/** Tab subtitle: "6 open", "Full" or "No slots". */
export const periodCountLabel = (open: number, total: number) => (total === 0 ? 'No slots' : open === 0 ? 'Full' : `${open} open`);

/** What an empty tab says. */
export const periodEmptyNote = (label: string, total: number) => (total === 0
  ? `No ${label.toLowerCase()} slots on this date.`
  : `All ${label.toLowerCase()} slots are booked. Try another time or date.`);
