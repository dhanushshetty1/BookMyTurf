// A player's bookings as the apps list them, kept free of React Native so it can be tested.

const startOf = (b: any) => new Date(b?.slot?.startTimeUTC).getTime();
const endOf = (b: any) => new Date(b?.slot?.endTimeUTC).getTime();

/**
 * Upcoming: not cancelled and not over yet (a game in progress is still upcoming), soonest
 * first. Past: everything else (played or cancelled), most recent first.
 */
export function splitBookings<B>(bookings: B[], now: number): { upcoming: B[]; past: B[] } {
  const upcoming: B[] = [];
  const past: B[] = [];
  for (const b of bookings) {
    const ends = endOf(b);
    const live = (b as any)?.bookingStatus !== 'CANCELLED' && (Number.isFinite(ends) ? ends : startOf(b)) > now;
    (live ? upcoming : past).push(b);
  }
  upcoming.sort((a, b) => startOf(a) - startOf(b));
  past.sort((a, b) => startOf(b) - startOf(a));
  return { upcoming, past };
}

/**
 * The status worth showing on a booking row, or null when it says nothing new (a confirmed
 * booking still to come): "Played", "Cancelled", "Payment pending", …
 */
export function bookingStatusLabel(status: string | undefined, upcoming: boolean): string | null {
  switch (status) {
    case 'CONFIRMED': return upcoming ? null : 'Played';
    case 'CANCELLED': return 'Cancelled';
    case 'PENDING': return 'Payment pending';
    case undefined: case '': return null;
    default: return status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, ' ');
  }
}

export interface InviteDetails {
  venue: string;
  location?: string | null;
  mapsUrl?: string | null;
  /** Each booked time: "Thu, 27 Nov", "6:00 PM - 7:00 PM", court, half court. */
  times: { day?: string; time?: string; court?: string | null; half?: boolean }[];
  /** The shared entry pass, when there is one. */
  pass?: string | null;
}

/**
 * The message players share to invite teammates: plain, short and complete (where, when,
 * how to get there, the entry pass), with no emoji or marketing.
 *
 *   Game on! Join me at Shetty Arena.
 *
 *   Thu, 27 Nov · 6:00 PM - 7:00 PM · Cricket
 *   Mysore
 *   Directions: https://maps.app.goo.gl/…
 *
 *   Entry pass: 123456
 *   Booked on TurfArena
 */
export function inviteMessage({ venue, location, mapsUrl, times, pass }: InviteDetails): string {
  const timeLine = (t: InviteDetails['times'][number]) =>
    [t.day, t.time, t.court ? `${t.court}${t.half ? ' (half court)' : ''}` : t.half ? 'Half court' : '']
      .filter(Boolean).join(' · ');
  const when = times.length > 1 ? times.map((t) => `- ${timeLine(t)}`) : times.map(timeLine);
  const where = [location, mapsUrl ? `Directions: ${mapsUrl}` : ''].filter(Boolean) as string[];
  return [
    `Game on! Join me at ${venue}.`,
    '',
    ...when,
    ...where,
    '',
    ...(pass ? [`Entry pass: ${pass}`] : []),
    'Booked on TurfArena',
  ].join('\n');
}

/** One game = one booking key: a multi-slot booking's slots share a group. */
export const bookingKey = (b: any): string => b?.bookingGroupId || b?.id;

/**
 * Games to feature at the top (Home, Bookings), soonest first, one booking (its first slot)
 * per game: every game that can be scored right now (it may have just ended), then the next
 * upcoming game if it is not already one of them.
 *
 * @param scorableKeys booking keys open for scoring now (see `openForScoring`)
 */
export function featuredGames<B>(bookings: B[], upcoming: B[], scorableKeys: string[]): B[] {
  const startOfB = (b: B) => new Date((b as any)?.slot?.startTimeUTC).getTime();
  const firstOf = (key: string) => bookings.filter((b) => bookingKey(b) === key).sort((a, b) => startOfB(a) - startOfB(b))[0];
  const keys = [...scorableKeys];
  const next = upcoming[0];
  if (next && !keys.includes(bookingKey(next))) keys.push(bookingKey(next));
  return keys.map(firstOf).filter((b): b is B => b !== undefined).sort((a, b) => startOfB(a) - startOfB(b));
}

/** The card label for a featured game. */
export const gameMoment = (b: any, now: number): 'Just played' | 'Playing now' | 'Your next game' => {
  const start = new Date(b?.slot?.startTimeUTC).getTime();
  const end = new Date(b?.slot?.endTimeUTC).getTime();
  if (end <= now) return 'Just played';
  return start <= now ? 'Playing now' : 'Your next game';
};

const turfIdOf = (b: any): string | undefined => b?.turfId || b?.turf?.id;
const courtIdOf = (b: any): string | undefined => b?.courtId || b?.court?.id;

/** The court the player last booked at this venue (confirmed bookings), or null. */
export function lastBookedCourtId(bookings: any[], turfId: string): string | null {
  let best: any = null;
  for (const b of bookings) {
    if (b?.bookingStatus !== 'CONFIRMED' || turfIdOf(b) !== turfId || !courtIdOf(b)) continue;
    if (!best || startOf(b) > startOf(best)) best = b;
  }
  return best ? courtIdOf(best)! : null;
}

/** What "Book again" reopens: a venue, court and clock time the player plays at. */
export interface BookAgain {
  turfId: string;
  courtId: string;
  turfName: string;
  courtName: string;
  /** Start time of day in IST, "HH:mm". */
  time: string;
}

/**
 * The player's usual game, from their confirmed bookings: the venue, court and start time
 * they have booked most often (the most recent one breaks a tie), or null with none.
 * `clockTime` turns a slot start into "HH:mm" (venue time).
 */
export function bookAgainTarget(bookings: any[], clockTime: (iso: string) => string): BookAgain | null {
  const groups = new Map<string, { count: number; latest: any }>();
  for (const b of bookings) {
    const turfId = turfIdOf(b);
    const courtId = courtIdOf(b);
    const time = b?.slot?.startTimeUTC ? clockTime(b.slot.startTimeUTC) : '';
    if (b?.bookingStatus !== 'CONFIRMED' || !turfId || !courtId || !time) continue;
    const key = `${turfId}|${courtId}|${time}`;
    const group = groups.get(key);
    if (!group) groups.set(key, { count: 1, latest: b });
    else {
      group.count += 1;
      if (startOf(b) > startOf(group.latest)) group.latest = b;
    }
  }
  let best: { count: number; latest: any } | null = null;
  for (const group of groups.values()) {
    if (!best || group.count > best.count || (group.count === best.count && startOf(group.latest) > startOf(best.latest))) best = group;
  }
  if (!best) return null;
  const b = best.latest;
  return {
    turfId: turfIdOf(b)!,
    courtId: courtIdOf(b)!,
    turfName: b.turf?.name || 'Your turf',
    courtName: b.court?.name || 'Court',
    time: clockTime(b.slot.startTimeUTC),
  };
}

/**
 * The calendar event for a booking's slots: from the first start to the last end on the first
 * day booked (a booking over several days adds that first day). Null when there are no times.
 */
export function calendarSpan(slots: { startTimeUTC?: string; endTimeUTC?: string }[], dayOf: (iso: string) => string): { start: Date; end: Date } | null {
  const valid = slots.filter((s) => s.startTimeUTC && s.endTimeUTC).sort((a, b) => Date.parse(a.startTimeUTC!) - Date.parse(b.startTimeUTC!));
  if (!valid.length) return null;
  const day = dayOf(valid[0].startTimeUTC!);
  const sameDay = valid.filter((s) => dayOf(s.startTimeUTC!) === day);
  return { start: new Date(sameDay[0].startTimeUTC!), end: new Date(Math.max(...sameDay.map((s) => Date.parse(s.endTimeUTC!)))) };
}
