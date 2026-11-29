// Merging a one-day availability refresh (`GET /turfs/:id/availability?date=`) into the
// cached turf. Pure, so it is tested in node.
import { toIsoDateKey } from './format';

export interface DayAvailability {
  /** India calendar day, YYYY-MM-DD. */
  date: string;
  courts: { id: string; slots: any[] }[];
}

/**
 * The turf with each returned court's slots on `day.date` replaced by the fresh ones (other
 * days untouched, kept in time order). Courts the refresh does not mention are left as they
 * are; the next full refresh settles them. Returns the same object when nothing changed.
 */
export function mergeDayAvailability<T extends { courts?: any[] }>(turf: T, day: DayAvailability): T {
  const fresh = new Map(day.courts.map((c) => [c.id, c.slots]));
  let changed = false;
  const courts = (turf.courts || []).map((court: any) => {
    const slots = fresh.get(court.id);
    if (!slots) return court;
    const others = (court.slots || []).filter((s: any) => toIsoDateKey(s.startTimeUTC) !== day.date);
    const before = (court.slots || []).filter((s: any) => toIsoDateKey(s.startTimeUTC) === day.date);
    const same = before.length === slots.length && before.every((s: any, i: number) => {
      const n = slots[i];
      return s.id === n.id && s.status === n.status && s.price === n.price && s.startTimeUTC === n.startTimeUTC && s.endTimeUTC === n.endTimeUTC;
    });
    if (same) return court;
    changed = true;
    const merged = [...others, ...slots].sort((a, b) => Date.parse(a.startTimeUTC) - Date.parse(b.startTimeUTC));
    return { ...court, slots: merged };
  });
  return changed ? { ...turf, courts } : turf;
}
