// The Turfs tab's list: one entry per venue with its courts (a court set is one row),
// filtered by sport and search, and sorted. Kept free of React Native so it can be tested.
import { courtSetDetails, groupCourts } from './courtSets';
import { sportLabel, toIsoDateKey } from './format';
import { distanceKm, type GeoPoint } from './geo';
import { openSlotsToday } from './home';
import { courtRateForDate, halfCourtRateForDate } from './pricing';

export type VenueSort = 'recommended' | 'nearest' | 'price';

export interface VenueCourtRow {
  id: string;
  /** The court the row opens (the first court of a set). */
  court: any;
  /** The court set this row stands for, or null for a single court. */
  setId: string | null;
  type: string;
  /** "Main arena" or "Badminton courts" */
  name: string;
  /** "Football", "4 courts · Wooden floor · Indoor", or '' when the name already says the sport. */
  detail: string;
  price: number;
  halfPrice: number | null;
  openToday: number;
}

export interface Venue {
  turf: any;
  rows: VenueCourtRow[];
  openToday: number;
  /** Cheapest full-court rate today among the rows shown. */
  fromPrice: number | null;
  distance: number | null;
}

const normalize = (value: string) => value.toLowerCase().replace(/[\s_/]+/g, '');

/** A court's (or set's) sport matches the filter; "All" matches everything. */
export const matchesSport = (type: string | null | undefined, sport: string) =>
  sport === 'All' || normalize(type || '').includes(normalize(sport));

/** A venue's bookable courts as list rows (a court set is one row), with today's price and open slots. */
export function venueCourtRows(turf: any, now: number): VenueCourtRow[] {
  const today = toIsoDateKey(new Date(now));
  const active = (turf.courts || []).filter((c: any) => c.status === 'ACTIVE');
  return groupCourts<any>(active, turf.courtSets).map((entry) => {
    const courts = entry.kind === 'set' ? entry.courts : [entry.court];
    const court = courts[0];
    const openToday = courts.reduce((sum: number, c: any) => sum + openSlotsToday(c, now), 0);
    if (entry.kind === 'set') {
      const extra = courtSetDetails(entry.set);
      return {
        id: `${turf.id}-${entry.key}`, court, setId: entry.set.id, type: entry.set.type, name: entry.set.name,
        detail: [`${courts.length} court${courts.length === 1 ? '' : 's'}`, extra].filter(Boolean).join(' · '),
        price: courtRateForDate(court, today), halfPrice: null, openToday,
      };
    }
    const sport = sportLabel(court.type);
    // "Cricket · Cricket" says nothing: drop the sport when the court is named after it.
    const detail = normalize(court.name || '') === normalize(sport) ? '' : sport;
    return {
      id: `${turf.id}-${entry.key}`, court, setId: null, type: court.type, name: court.name || sport, detail,
      price: courtRateForDate(court, today), halfPrice: halfCourtRateForDate(court, today), openToday,
    };
  });
}

/**
 * Venues for the Turfs tab. A venue is listed when at least one of its courts matches the
 * sport and the search (venue name, area, court name or sport); only matching courts are
 * shown on it. Recommended: most open today first, then name; nearest needs a position.
 */
export function venueList(turfs: any[], { sport = 'All', query = '', sort = 'recommended', now, position = null }: {
  sport?: string; query?: string; sort?: VenueSort; now: number; position?: GeoPoint | null;
}): Venue[] {
  const q = query.trim().toLowerCase();
  const venues: Venue[] = [];
  for (const turf of turfs) {
    const venueText = `${turf.name} ${turf.location}`.toLowerCase();
    const rows = venueCourtRows(turf, now).filter((row) => matchesSport(row.type, sport)
      && (!q || venueText.includes(q) || `${row.name} ${row.type} ${sportLabel(row.type)}`.toLowerCase().includes(q)));
    if (!rows.length) continue;
    const prices = rows.map((r) => r.price).filter((p) => p > 0);
    venues.push({
      turf, rows,
      openToday: rows.reduce((sum, r) => sum + r.openToday, 0),
      fromPrice: prices.length ? Math.min(...prices) : null,
      distance: distanceKm(position, turf),
    });
  }
  const byName = (a: Venue, b: Venue) => String(a.turf.name).localeCompare(String(b.turf.name));
  const compare: Record<VenueSort, (a: Venue, b: Venue) => number> = {
    recommended: (a, b) => b.openToday - a.openToday || byName(a, b),
    nearest: (a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity) || byName(a, b),
    price: (a, b) => (a.fromPrice ?? Infinity) - (b.fromPrice ?? Infinity) || byName(a, b),
  };
  return venues.sort(compare[sort]);
}
