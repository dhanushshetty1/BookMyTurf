// Home dashboard figures, kept free of React Native so they can be tested.
import { isSlotOpen } from './pricing';
import { toIsoDateKey, todayIsoInIndia } from './format';

export const HOME_SPORTS = ['FOOTBALL', 'CRICKET', 'TENNIS', 'PICKLEBALL', 'BADMINTON'] as const;
export type HomeSport = (typeof HOME_SPORTS)[number];

const activeCourts = (turf: any): any[] => (turf?.courts || []).filter((c: any) => c.status === 'ACTIVE');

/**
 * Open slots left today (India time) on one court. The server counts them (`openSlotsToday`);
 * an older server only sends the next few slots, which are counted instead.
 */
export const openSlotsToday = (court: any, now: number): number => {
  if (typeof court?.openSlotsToday === 'number') return court.openSlotsToday;
  const today = todayIsoInIndia(now);
  return (court?.slots || []).filter((s: any) => isSlotOpen(court, s, now) && toIsoDateKey(s.startTimeUTC) === today).length;
};

/** How many venues have at least one active court of each sport. */
export const venuesBySport = (turfs: any[]): Record<HomeSport, number> => {
  const counts = Object.fromEntries(HOME_SPORTS.map((s) => [s, 0])) as Record<HomeSport, number>;
  for (const turf of turfs) {
    const types = new Set(activeCourts(turf).map((c) => c.type));
    for (const sport of HOME_SPORTS) if (types.has(sport)) counts[sport] += 1;
  }
  return counts;
};

/** "Live now", "In 25 min", "In 3 h 10 min", "Tomorrow", or '' for later (the date says it). */
export const startsIn = (startMs: number, endMs: number, now: number): string => {
  if (now >= startMs && now < endMs) return 'Live now';
  const minutes = Math.round((startMs - now) / 60_000);
  if (minutes < 0) return '';
  if (minutes < 60) return `In ${Math.max(1, minutes)} min`;
  const today = todayIsoInIndia(now);
  const day = toIsoDateKey(new Date(startMs));
  if (day === today) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `In ${h} h${m ? ` ${m} min` : ''}`;
  }
  return day === todayIsoInIndia(now + 86_400_000) ? 'Tomorrow' : '';
};
