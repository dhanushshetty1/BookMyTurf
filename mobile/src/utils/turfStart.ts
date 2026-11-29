// Where the turf page opens: which court (or court set), which date, and, from "Book again",
// which time is already picked. Pure, so it is tested in node.
import { groupCourts } from './courtSets';
import { istClockTime, toIsoDateKey } from './format';
import { firstDisplayDate } from './pricing';

export interface TurfStart {
  setId?: string;
  courtId?: string;
  date?: string | null;
  /** A free slot at the requested time, to add to the booking straight away. */
  slot?: any;
}

/**
 * The court the player came for (`requestedCourtId`), else the one they last booked here,
 * else the only one there is; on its first date with an open slot. With `requestedTime`
 * ("HH:mm"), the first future day that time is free on that court instead, with the slot.
 */
export function initialSelection(
  turf: any,
  { requestedCourtId, lastCourtId, requestedTime, now }: { requestedCourtId?: string | null; lastCourtId?: string | null; requestedTime?: string | null; now: number },
): TurfStart {
  const active = (turf?.courts || []).filter((c: any) => c.status === 'ACTIVE');
  const entries = groupCourts(active, turf?.courtSets);
  const entryFor = (courtId?: string | null) => (courtId
    ? entries.find((e) => (e.kind === 'set' ? e.courts.some((c: any) => c.id === courtId) : e.court.id === courtId))
    : undefined);
  const entry = entryFor(requestedCourtId) ?? entryFor(lastCourtId) ?? (entries.length === 1 ? entries[0] : undefined);
  if (!entry) return {};
  if (entry.kind === 'set') return { setId: entry.set.id };

  const court: any = entry.court;
  if (requestedTime) {
    const slot = [...(court.slots || [])]
      .sort((a: any, b: any) => Date.parse(a.startTimeUTC) - Date.parse(b.startTimeUTC))
      .find((s: any) => s.status === 'AVAILABLE' && Date.parse(s.startTimeUTC) > now && istClockTime(s.startTimeUTC) === requestedTime);
    if (slot) return { courtId: court.id, date: toIsoDateKey(slot.startTimeUTC), slot };
  }
  return { courtId: court.id, date: firstDisplayDate(court, now) };
}
