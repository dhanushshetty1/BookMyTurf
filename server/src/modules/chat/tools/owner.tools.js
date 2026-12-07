// Owner lookups: today, bookings, venues and offers at the owner's own venues.
//
// Owner screens show only positive or neutral numbers (earned, games, schedule): no occupancy,
// no "slots left" unsold counts, no online-vs-walk-in money split, no week-over-week comparison.
// These tools follow the same rule by never returning such data, so the assistant cannot show it.
import { z } from 'zod';
import prisma from '../../../core/config/db.js';
import * as bookingService from '../../booking/booking.service.js';
import { OWNER_RECENT_DAYS } from '../../booking/booking.repo.js';
import * as offerService from '../../offer/offer.service.js';
import { ownerValue } from '../../offer/offer.rules.js';
import { httpError } from '../../../core/utils/http-error.js';
import { daysFromToday, isRealDate, istDate, istDay, istRange, istTime } from '../chat.time.js';
import { defineTool } from './registry.js';
import { OWNER, courtLabel, firstN, gameKey, isoDate, rupees, searchText, sportName } from './shared.js';

const CANCELLED_BY = { PLAYER: 'the player', VENUE: 'your venue', ADMIN: 'TurfArena', SYSTEM: 'not paid (checkout ended)' };

export const ownerToday = defineTool({
  name: 'owner_today',
  description: 'The owner\'s day: today\'s games (who, which court, when, amount, checked in at the gate or not) and what they earned today and in the last 7 days. '
    + 'Walk-in and online bookings count together; earnings count confirmed games by the day they are played.',
  roles: OWNER,
  status: 'Opening today\'s schedule…',
  input: z.object({}),
  run: async (_input, { user }) => {
    const o = await bookingService.getOwnerOverview(user.id);
    const { items, more } = firstN(o.schedule, 30);
    return {
      date: o.date,
      today: { games: o.today.games, earned: rupees(o.today.revenue) },
      last7Days: { games: o.week.games, earned: rupees(o.week.revenue) },
      schedule: items.map((g) => ({
        code: g.bookingCode,
        customer: g.customerName,
        walkIn: g.isOffline,
        venue: g.turfName,
        courts: g.courts,
        when: istRange(g.startTimeUTC, g.endTimeUTC),
        halfCourt: g.bookingType === 'HALF',
        amount: rupees(g.totalAmount),
        // Checked in at the gate (the pass was scanned or its code entered), with the time.
        checkedIn: g.checkedInAt ? istTime(g.checkedInAt) : null,
      })),
      ...(more ? { moreGames: more } : {}),
    };
  },
});

export const ownerBookings = defineTool({
  name: 'owner_bookings',
  description: `Bookings at the owner's venues from the last ${OWNER_RECENT_DAYS} days and everything upcoming, `
    + 'filtered by date, venue, court, status or customer name / booking code. Up to 25 games, by start time. '
    + 'Contact details stay on the Bookings screen.',
  roles: OWNER,
  status: 'Searching your bookings…',
  input: z.object({
    date: isoDate.optional(),
    venue: searchText.optional().describe('Part of the venue name.'),
    court: searchText.optional().describe('Part of the court name.'),
    status: z.enum(['PENDING', 'CONFIRMED', 'CANCELLED']).optional(),
    customer: searchText.optional().describe('Part of the customer\'s name, or a booking code.'),
  }),
  run: async ({ date, venue, court, status, customer }, { user, now }) => {
    if (date && !isRealDate(date)) throw httpError(400, 'That is not a real date.');
    if (date && daysFromToday(date, now) < -OWNER_RECENT_DAYS) {
      return { note: `Only the last ${OWNER_RECENT_DAYS} days and upcoming bookings are searched here. Older ones are on the Bookings screen.` };
    }
    const { bookings } = await bookingService.getOwnerBookings(user.id);
    const has = (value, part) => String(value || '').toLowerCase().includes(part.toLowerCase());
    const rows = bookings.filter((b) => (!date || istDate(b.slot.startTimeUTC) === date)
      && (!venue || has(b.turf?.name, venue))
      && (!court || has(b.court?.name, court))
      && (!status || b.bookingStatus === status)
      && (!customer || has(b.isOffline ? b.guestName : b.user?.name, customer) || has(b.bookingCode, customer)));
    const games = new Map();
    for (const b of rows) games.set(gameKey(b), [...(games.get(gameKey(b)) || []), b]);
    const list = [...games.values()].map((group) => {
      const first = group[0];
      const start = new Date(Math.min(...group.map((b) => new Date(b.slot.startTimeUTC).getTime())));
      const end = new Date(Math.max(...group.map((b) => new Date(b.slot.endTimeUTC).getTime())));
      return {
        code: first.bookingCode,
        customer: (first.isOffline ? first.guestName : first.user?.name) || 'Customer',
        walkIn: first.isOffline,
        venue: first.turf?.name,
        courts: [...new Set(group.map((b) => courtLabel(b.court?.name, b.court?.type)))],
        when: istRange(start, end),
        startsAt: start.toISOString(),
        status: first.bookingStatus,
        payment: first.paymentStatus,
        amount: rupees(group.reduce((sum, b) => sum + ownerValue(b), 0)),
        ...(first.checkedInAt ? { checkedIn: istTime(first.checkedInAt) } : {}),
        ...(first.bookingStatus === 'CANCELLED' && first.cancelledBy ? { cancelledBy: CANCELLED_BY[first.cancelledBy], reason: first.cancelReason } : {}),
      };
    });
    // Upcoming games first (soonest first), then past ones (latest first).
    const nowIso = now.toISOString();
    const upcoming = list.filter((g) => g.startsAt >= nowIso).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const past = list.filter((g) => g.startsAt < nowIso).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
    const { items, more } = firstN([...upcoming, ...past], 25);
    return { games: items.map(({ startsAt, ...g }) => g), ...(more ? { more } : {}) };
  },
});

export const ownerVenues = defineTool({
  name: 'owner_venues',
  description: 'The owner\'s venues: status, courts and court sets with prices, and the last date each court has slots for '
    + '(players can only book dates that have slots; more are made on the My venues screen).',
  roles: OWNER,
  status: 'Checking your venues…',
  input: z.object({}),
  run: async (_input, { user, now }) => {
    const turfs = await prisma.turf.findMany({
      where: { ownerId: user.id },
      orderBy: { name: 'asc' },
      select: {
        id: true, name: true, location: true, status: true,
        courtSets: { select: { id: true, name: true, type: true, pricePerHour: true, weekendPricePerHour: true } },
        courts: { orderBy: { name: 'asc' }, select: { id: true, name: true, type: true, status: true, pricePerHour: true, weekendPricePerHour: true, allowHalfCourtBooking: true, courtSetId: true } },
      },
    });
    const courtIds = turfs.flatMap((t) => t.courts.map((c) => c.id));
    const lastSlots = courtIds.length
      ? await prisma.slot.groupBy({ by: ['courtId'], where: { courtId: { in: courtIds }, startTimeUTC: { gt: now } }, _max: { startTimeUTC: true } })
      : [];
    const lastByCourt = new Map(lastSlots.map((r) => [r.courtId, r._max.startTimeUTC]));
    return {
      venues: turfs.map((t) => ({
        name: t.name,
        area: t.location,
        status: t.status,
        courts: t.courts.map((c) => ({
          name: c.name,
          sport: sportName(c.type),
          status: c.status,
          set: t.courtSets.find((s) => s.id === c.courtSetId)?.name || null,
          pricePerHour: c.pricePerHour,
          weekendPricePerHour: c.weekendPricePerHour,
          halfCourtBooking: c.allowHalfCourtBooking,
          slotsUntil: lastByCourt.get(c.id) ? istDay(lastByCourt.get(c.id)) : 'no upcoming slots',
          lastSlotDate: lastByCourt.get(c.id) ? istDate(lastByCourt.get(c.id)) : null,
        })),
      })),
    };
  },
});

export const ownerOffers = defineTool({
  name: 'owner_offers',
  description: 'The offers at the owner\'s venues (kind, status, how many bookings used them) and the kinds of offer the platform '
    + 'currently lets owners create, with the largest % and Rs off allowed. Offers are created and changed on the Offers screen.',
  roles: OWNER,
  status: 'Checking your offers…',
  input: z.object({}),
  run: async (_input, { user }) => {
    const { offers, rules } = await offerService.listOwnerOffers(user.id);
    const { items, more } = firstN(offers, 20);
    return {
      offers: items.map((o) => ({ title: o.title, kind: o.kindLabel, venue: o.venue?.name, summary: o.summary, conditions: o.conditions, status: o.status, bookingsUsed: o.uses, code: o.code })),
      ...(more ? { moreOffers: more } : {}),
      youMayCreate: rules.map((r) => ({ kind: r.label, allowed: r.enabled, how: r.help, maxPercent: r.maxPercent, maxRupeesOff: r.maxAmount })),
    };
  },
});

export const OWNER_TOOLS = [ownerToday, ownerBookings, ownerVenues, ownerOffers];
