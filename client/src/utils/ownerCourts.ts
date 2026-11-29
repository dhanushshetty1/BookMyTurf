/**
 * Owner court cards: how far ahead players can book a court, in one line.
 * Same rules on the website and the mobile app (client/ and mobile/ src/utils/ownerCourts.ts).
 * It names a date rather than counting free slots, so a quiet week never reads as "unsold".
 */
import { toIsoDateKey } from './formatDate';
import { dayLabel } from './ownerBookings';

/** Slots ending this many days ahead (or sooner) are flagged as running out. */
export const RUNNING_OUT_DAYS = 2;

const DAY_MS = 86_400_000;

interface CourtWithSlots {
  slots?: { startTimeUTC: string; status?: string }[] | null;
}

/** The India day (YYYY-MM-DD) of the latest slot still to come on these courts, or null when none. Blocked slots don't count. */
export function lastSlotDay(courts: CourtWithSlots[], now: number): string | null {
  let latest = -Infinity;
  for (const court of courts) {
    for (const slot of court.slots || []) {
      const start = Date.parse(slot.startTimeUTC);
      if (start > now && slot.status !== 'BLOCKED' && start > latest) latest = start;
    }
  }
  return Number.isFinite(latest) ? toIsoDateKey(new Date(latest)) : null;
}

/** "Slots open until Fri, 4 Dec", or a warning when there are none or they run out within RUNNING_OUT_DAYS. */
export function slotsStatus(courts: CourtWithSlots[], now: number): { warn: boolean; text: string } {
  const day = lastSlotDay(courts, now);
  if (!day) return { warn: true, text: 'No upcoming slots: players can’t book yet' };
  const daysLeft = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${toIsoDateKey(new Date(now))}T00:00:00Z`)) / DAY_MS);
  const label = dayLabel(day, now);
  if (daysLeft <= RUNNING_OUT_DAYS) {
    return { warn: true, text: `Slots run out ${daysLeft <= 1 ? label.toLowerCase() : `on ${label}`}: add more to keep taking bookings` };
  }
  return { warn: false, text: `Slots open until ${label}` };
}
