// Player lookups. Every one wraps the same service the apps use, so answers match the screens.
import { z } from 'zod';
import prisma from '../../../core/config/db.js';
import { bookingWindowEnd, bookingWindowMessage } from '../../../core/utils/booking-window.js';
import { httpError } from '../../../core/utils/http-error.js';
import * as turfService from '../../turf/turf.service.js';
import * as bookingService from '../../booking/booking.service.js';
import { calculateBookingAmount } from '../../booking/booking.repo.js';
import * as offerService from '../../offer/offer.service.js';
import * as liveMatchService from '../../live-match/live-match.service.js';
import { clockMinutes, daysFromToday, isRealDate, istClock, istDate, istDay, istRange, istTime, istToUtc } from '../chat.time.js';
import { defineTool } from './registry.js';
import { PLAYER, clock, courtLabel, firstN, gameKey, id, isoDate, rupees, searchText, sport, sportName } from './shared.js';

const BOOKABLE = new Set(['AVAILABLE', 'PARTIALLY_BOOKED']);
export const VENUES_PER_PAGE = 8;

/** A venue by id for players, or a clear "not found" the assistant can say. */
const listedVenue = async (turfId) => {
  try {
    return await turfService.getTurfDetails(turfId);
  } catch (error) {
    if (error.status === 404) throw httpError(404, 'That venue was not found or is not open for booking right now.');
    throw error;
  }
};

export const searchVenues = defineTool({
  name: 'search_venues',
  description: 'Find venues players can book, by name, area or court name, and/or sport. Returns up to 8 with sports, '
    + 'starting prices, how many open slots they have today and this week, their next open times and offers. '
    + 'For "near me", ask the player for their area first. An empty search lists venues by name.',
  roles: PLAYER,
  status: 'Searching venues…',
  input: z.object({
    query: searchText.optional().describe('Venue name, area (e.g. Indiranagar) or court name.'),
    sport: sport.optional(),
    page: z.number().int().min(1).max(50).default(1).describe('Page of results (8 per page) when "more" was above 0.'),
  }),
  run: async ({ query, sport: type, page }) => {
    const offset = (page - 1) * VENUES_PER_PAGE;
    const { turfs, total } = await turfService.getAllTurfs({ search: query, sport: type, limit: VENUES_PER_PAGE, offset });
    return {
      found: total,
      venues: turfs.map((turf) => {
        const courts = turf.courts.filter((c) => !type || c.type === type);
        const prices = [...courts.map((c) => c.pricePerHour), ...(turf.courtSets || []).filter((s) => !type || s.type === type).map((s) => s.pricePerHour)];
        const nextOpen = courts
          .flatMap((c) => c.slots.filter((s) => BOOKABLE.has(s.status)))
          .sort((a, b) => new Date(a.startTimeUTC) - new Date(b.startTimeUTC))
          .map((s) => `${istDay(s.startTimeUTC)}, ${istTime(s.startTimeUTC)}`)
          .filter((time, i, all) => all.indexOf(time) === i)
          .slice(0, 3);
        return {
          turfId: turf.id,
          name: turf.name,
          area: turf.location,
          sports: [...new Set(turf.courts.map((c) => sportName(c.type)))],
          priceFromPerHour: prices.length ? Math.min(...prices) : null,
          openSlotsToday: courts.reduce((sum, c) => sum + (c.openSlotsToday || 0), 0),
          openSlotsThisWeek: courts.reduce((sum, c) => sum + (c.openSlotCount || 0), 0),
          nextOpen,
          offers: (turf.offers || []).filter((o) => !type || !o.sports.length || o.sports.includes(type)).map((o) => o.text),
        };
      }),
      page,
      more: Math.max(0, total - offset - turfs.length),
    };
  },
});

export const getVenue = defineTool({
  name: 'get_venue',
  description: 'One venue\'s details: address, hours, facilities, contact number, its courts and court sets with prices, '
    + 'and the offers players can get there (with coupon codes that are public).',
  roles: PLAYER,
  status: 'Opening the venue…',
  input: z.object({ turfId: id('venue') }),
  run: async ({ turfId }) => {
    const [turf, offers] = await Promise.all([listedVenue(turfId), offerService.listVenueOffers(turfId)]);
    const sets = turf.courtSets || [];
    return {
      turfId: turf.id,
      name: turf.name,
      area: turf.location,
      address: turf.address,
      hours: turf.openingTime && turf.closingTime ? `${turf.openingTime} – ${turf.closingTime}` : null,
      phone: turf.contactNumber,
      facilities: turf.facilities,
      mapsUrl: turf.googleMapsUrl,
      courts: turf.courts.filter((c) => !c.courtSetId).map((c) => ({
        courtId: c.id,
        name: c.name,
        sport: sportName(c.type),
        pricePerHour: c.pricePerHour,
        weekendPricePerHour: c.weekendPricePerHour,
        halfCourt: c.allowHalfCourtBooking ? { pricePerHour: c.halfCourtPricePerHour, weekendPricePerHour: c.halfCourtWeekendPricePerHour } : null,
      })),
      courtSets: sets.map((s) => ({
        courtSetId: s.id,
        name: s.name,
        sport: sportName(s.type),
        courts: turf.courts.filter((c) => c.courtSetId === s.id).length,
        indoor: s.isIndoor,
        surface: s.surface,
        pricePerHour: s.pricePerHour,
        weekendPricePerHour: s.weekendPricePerHour,
        howBookingWorks: 'Players book a time and get any free court of the set.',
      })),
      offers: offers.map((o) => ({ title: o.title, summary: o.summary, conditions: o.conditions, code: o.code, fromPlatform: o.fromPlatform })),
    };
  },
});

/** A slot's price as checkout will charge it, and the happy-hours price when one applies. */
const slotPrices = (court, slot, type) => {
  const price = calculateBookingAmount(court, slot, type);
  const offer = slot.offer?.[type];
  return { price: rupees(price), ...(offer?.after != null && offer.after < price ? { offerPrice: rupees(offer.after) } : {}) };
};

export const checkAvailability = defineTool({
  name: 'check_availability',
  description: 'Free slots at one venue on one day (India time), optionally for one sport and a time range. '
    + 'Courts list their free slots with prices; court sets list times with how many courts are free. '
    + 'Prices are what checkout charges; offerPrice is a happy-hours price. Availability changes: say so.',
  roles: PLAYER,
  status: 'Checking free slots…',
  input: z.object({
    turfId: id('venue'),
    date: isoDate,
    sport: sport.optional(),
    from: clock.optional().describe('Earliest start time, 24-hour HH:MM (India time).'),
    to: clock.optional().describe('Latest start time (exclusive), 24-hour HH:MM.'),
  }),
  run: async ({ turfId, date, sport: type, from, to }, { now }) => {
    if (!isRealDate(date)) throw httpError(400, 'That is not a real date.');
    if (daysFromToday(date, now) < 0) throw httpError(400, 'That date has already passed.');
    if (istToUtc(date) >= bookingWindowEnd(now)) return { date, open: false, message: bookingWindowMessage() };

    const turf = await listedVenue(turfId);
    const fromMin = from ? clockMinutes(from) : 0;
    const toMin = to ? clockMinutes(to) : 24 * 60;
    const onTheDay = (slot) => {
      if (istDate(slot.startTimeUTC) !== date || new Date(slot.startTimeUTC) <= now) return false;
      const minute = clockMinutes(istClock(slot.startTimeUTC));
      return minute >= fromMin && minute < toMin;
    };
    const courts = turf.courts.filter((c) => !type || c.type === type);
    let shown = 0;
    const CAP = 48;

    const singles = courts.filter((c) => !c.courtSetId).map((court) => {
      const free = court.slots.filter((s) => onTheDay(s) && BOOKABLE.has(s.status))
        .filter((s) => s.status === 'AVAILABLE' || court.allowHalfCourtBooking);
      const { items, more } = firstN(free, Math.max(0, Math.min(16, CAP - shown)));
      shown += items.length;
      return {
        courtId: court.id,
        court: court.name,
        sport: sportName(court.type),
        free: items.map((s) => {
          const halfOnly = s.status === 'PARTIALLY_BOOKED';
          return {
            slotId: s.id,
            at: new Date(s.startTimeUTC).toISOString(),
            time: `${istTime(s.startTimeUTC)} – ${istTime(s.endTimeUTC)}`,
            ...(halfOnly ? { halfCourtOnly: true, ...slotPrices(court, s, 'HALF') } : slotPrices(court, s, 'FULL')),
            ...(court.allowHalfCourtBooking && !halfOnly ? { halfCourt: slotPrices(court, s, 'HALF') } : {}),
          };
        }),
        ...(more ? { moreFree: more } : {}),
      };
    });

    const sets = (turf.courtSets || []).filter((set) => !type || set.type === type).map((set) => {
      const members = courts.filter((c) => c.courtSetId === set.id);
      const byStart = new Map();
      for (const court of members) {
        for (const slot of court.slots) {
          if (!onTheDay(slot) || slot.status !== 'AVAILABLE') continue;
          const at = new Date(slot.startTimeUTC).toISOString();
          const entry = byStart.get(at) || { at, time: `${istTime(slot.startTimeUTC)} – ${istTime(slot.endTimeUTC)}`, freeCourts: 0, ...slotPrices(court, slot, 'FULL') };
          entry.freeCourts += 1;
          byStart.set(at, entry);
        }
      }
      const times = [...byStart.values()].sort((a, b) => a.at.localeCompare(b.at));
      const { items, more } = firstN(times, Math.max(0, Math.min(16, CAP - shown)));
      shown += items.length;
      return { courtSetId: set.id, name: set.name, sport: sportName(set.type), courts: members.length, freeTimes: items, ...(more ? { moreFree: more } : {}) };
    });

    const anyFree = singles.some((c) => c.free.length) || sets.some((s) => s.freeTimes.length);
    return {
      venue: turf.name,
      date,
      day: istDay(istToUtc(date, 12 * 60)),
      courts: singles.filter((c) => c.free.length || c.moreFree),
      courtSets: sets.filter((s) => s.freeTimes.length || s.moreFree),
      ...(anyFree ? {} : { note: 'No free slots match. Suggest another time, day or venue.' }),
    };
  },
});

export const quotePrice = defineTool({
  name: 'quote_price',
  description: 'The price of booking one or more slots at one venue, as checkout would charge it: subtotal, the best offer '
    + 'applied, an optional coupon code checked, loyalty rewards in progress, and the refund policy. Does not book or hold anything.',
  roles: PLAYER,
  status: 'Working out the price…',
  input: z.object({
    turfId: id('venue'),
    slots: z.array(z.object({
      slotId: id('slot').optional().describe('For a single court: the slotId from check_availability.'),
      halfCourt: z.boolean().optional().describe('Book half the court (only where allowed).'),
      courtSetId: id('court set').optional().describe('For a court set: its id, with `at`.'),
      at: z.iso.datetime({ offset: true }).optional().describe('For a court set: the start time from check_availability.'),
    })).min(1).max(8),
    code: z.string().trim().max(30).optional().describe('A coupon code the player typed.'),
  }),
  run: async ({ turfId, slots, code }, { user }) => {
    const items = slots.map((s) => {
      if (s.slotId) return { slotId: s.slotId, bookingType: s.halfCourt ? 'HALF' : 'FULL' };
      if (s.courtSetId && s.at) return { courtSetId: s.courtSetId, startTimeUTC: s.at };
      throw httpError(400, 'Each slot needs a slotId, or a courtSetId with at.');
    });
    const q = await offerService.quote(user.id, { turfId, items, code });
    return {
      subtotal: q.subtotal,
      discount: q.discount,
      total: q.total,
      offerApplied: q.applied ? { title: q.applied.title, summary: q.applied.summary, fromPlatform: q.applied.fromPlatform } : null,
      code: q.code,
      rewardsInProgress: q.rewards.map((r) => r.progress),
      refundPolicy: q.refundPolicy,
    };
  },
});

const REFUND_WORDS = {
  PENDING: 'being processed', PROCESSING: 'being processed', PROCESSED: 'refunded',
  FAILED: 'delayed: our team is checking it', RECONCILIATION_REQUIRED: 'delayed: our team is checking it',
};

const CANCELLED_BY = { PLAYER: 'you', VENUE: 'the venue (full refund)', ADMIN: 'TurfArena', SYSTEM: 'checkout ended before payment' };

export const myBookings = defineTool({
  name: 'my_bookings',
  description: 'The signed-in player\'s own bookings: upcoming (soonest first) or past (latest first), each as one game with its '
    + 'bookingId, code, venue, courts, time, status, what was paid and saved, whether it was checked in at the gate or moved, '
    + 'who cancelled it and why, and the refund state of cancelled paid bookings.',
  roles: PLAYER,
  status: 'Looking at your bookings…',
  input: z.object({ which: z.enum(['upcoming', 'past']).default('upcoming') }),
  run: async ({ which }, { user, now }) => {
    const { bookings, played } = await bookingService.getMyBookingsPage(user.id);
    const rows = bookings.filter((b) => (which === 'upcoming' ? new Date(b.slot.endTimeUTC) > now : new Date(b.slot.endTimeUTC) <= now));
    const games = new Map();
    for (const b of rows) {
      const key = gameKey(b);
      const game = games.get(key) || { rows: [] };
      game.rows.push(b);
      games.set(key, game);
    }
    const list = [...games.values()].map(({ rows: group }) => {
      const first = group[0];
      const start = new Date(Math.min(...group.map((b) => new Date(b.slot.startTimeUTC).getTime())));
      const end = new Date(Math.max(...group.map((b) => new Date(b.slot.endTimeUTC).getTime())));
      return {
        bookingId: first.id,
        groupId: first.bookingGroupId || null,
        code: first.bookingCode,
        venue: first.turf.name,
        area: first.turf.location,
        courts: [...new Set(group.map((b) => courtLabel(b.court.name, b.court.type)))],
        when: istRange(start, end),
        startsAt: start.toISOString(),
        status: first.bookingStatus,
        payment: first.paymentStatus,
        halfCourt: first.bookingType === 'HALF',
        paid: rupees(group.reduce((sum, b) => sum + b.totalAmount, 0)),
        saved: rupees(group.reduce((sum, b) => sum + (b.discountAmount || 0), 0)),
        offer: first.bookingGroup?.offerTitle || null,
        ...(first.checkedInAt ? { checkedInAt: istTime(first.checkedInAt) } : {}),
        ...(first.rescheduleCount ? { movedFrom: first.movedFromStartUTC ? `${istDay(first.movedFromStartUTC)}, ${istTime(first.movedFromStartUTC)}${first.movedFromCourtName ? ` · ${first.movedFromCourtName}` : ''}` : 'another time' } : {}),
        ...(first.bookingStatus === 'CANCELLED' && first.cancelledBy ? { cancelledBy: CANCELLED_BY[first.cancelledBy], ...(first.cancelledBy === 'VENUE' ? { venueReason: first.cancelReason } : {}) } : {}),
      };
    });
    list.sort((a, b) => (which === 'upcoming' ? a.startsAt.localeCompare(b.startsAt) : b.startsAt.localeCompare(a.startsAt)));
    const { items, more } = firstN(list, 10);

    // Refund state of cancelled, paid bookings (ids are the player's own, from the list above).
    const cancelled = items.filter((g) => g.status === 'CANCELLED' && g.payment === 'SUCCESS');
    if (cancelled.length) {
      const payments = await prisma.payment.findMany({
        where: { OR: [{ bookingGroupId: { in: cancelled.map((g) => g.groupId).filter(Boolean) } }, { bookingId: { in: cancelled.map((g) => g.bookingId) } }] },
        select: { bookingId: true, bookingGroupId: true, refund: { select: { status: true, amountPaise: true, processedAt: true, providerCreatedAt: true, providerRefundId: true } } },
      });
      for (const game of cancelled) {
        const refund = payments.find((p) => (game.groupId ? p.bookingGroupId === game.groupId : p.bookingId === game.bookingId))?.refund;
        game.refund = refund
          ? {
            state: REFUND_WORDS[refund.status],
            amount: rupees(refund.amountPaise / 100),
            ...(refund.providerCreatedAt ? { sentToBankOn: istDay(refund.providerCreatedAt) } : {}),
            // The reference the bank knows the refund by (players give it to their bank if it doesn't show).
            ...(refund.providerRefundId ? { reference: refund.providerRefundId } : {}),
            ...(refund.processedAt ? { refundedOn: istDay(refund.processedAt), bankNote: 'Banks usually take 5–7 working days to show it.' } : {}),
          }
          : { state: 'no refund (cancelled too close to the game, or not paid online)' };
      }
    }
    return { which, games: items.map(({ groupId, ...g }) => g), ...(more ? { more } : {}), gamesPlayed: played };
  },
});

export const cancellationPreview = defineTool({
  name: 'cancellation_preview',
  description: 'Whether the player can cancel one of their bookings right now and exactly how much they would get back '
    + '(by the current refund steps). Does not cancel: cancelling is done on the booking screen.',
  roles: PLAYER,
  status: 'Checking the refund…',
  input: z.object({ bookingId: id('booking') }),
  run: async ({ bookingId }, { user }) => {
    const preview = await bookingService.previewOwnCancellation(bookingId, user.id);
    return preview.canCancel
      ? { canCancel: true, paidOnline: rupees(preview.paid), refundPercent: preview.refundPercent, refundAmount: rupees(preview.refundAmount) }
      : { canCancel: false, reason: preview.reason };
  },
});

export const rescheduleOptions = defineTool({
  name: 'reschedule_options',
  description: 'Whether the player can reschedule one of their bookings to another time (free, same venue, sport and price), '
    + 'how many reschedules are left, and the free times on a date. Does not reschedule: that is done on the booking screen (Reschedule).',
  roles: PLAYER,
  status: 'Looking for other times…',
  input: z.object({ bookingId: id('booking'), date: isoDate }),
  run: async ({ bookingId, date }, { user }) => {
    if (!isRealDate(date)) throw httpError(400, 'That is not a real date.');
    const options = await bookingService.rescheduleOptions(bookingId, user.id, date);
    if (!options.canMove) return { canMove: false, reason: options.reason };
    const { items, more } = firstN(options.slots, 20);
    return {
      canMove: true,
      reschedulesLeft: options.movesLeft,
      price: rupees(options.price),
      date,
      freeTimes: items.map((s) => ({ court: s.courtName, time: istRange(s.startTimeUTC, s.endTimeUTC) })),
      ...(more ? { more } : {}),
    };
  },
});

export const myOffers = defineTool({
  name: 'my_offers',
  description: 'Platform-wide offers the signed-in player can still use (venue offers come with get_venue), and their '
    + 'loyalty rewards: progress (played of everyN) and whether a reward is waiting (unlocked), with its venue.',
  roles: PLAYER,
  status: 'Looking for offers…',
  input: z.object({}),
  run: async (_input, { user }) => {
    const [offers, rewards] = await Promise.all([offerService.listPlatformOffers(user.id), offerService.listMyRewards(user.id)]);
    return {
      offers: offers.map((o) => ({ title: o.title, summary: o.summary, conditions: o.conditions, code: o.code })),
      rewards: rewards.map((r) => ({
        title: r.title, reward: r.discount, venue: r.venue?.name || 'any venue', everyN: r.everyN, playedThisRound: r.inRound, unlocked: r.unlocked,
      })),
    };
  },
});

export const myLiveMatches = defineTool({
  name: 'my_live_matches',
  description: 'Cricket matches the signed-in player scored and shared, with their watch codes, newest first.',
  roles: PLAYER,
  status: 'Finding your matches…',
  input: z.object({}),
  run: async (_input, { user }) => {
    const matches = await liveMatchService.listMyMatches(user.id);
    return {
      matches: matches.slice(0, 10).map((m) => ({
        code: m.code,
        status: m.status,
        title: m.summary?.title,
        venue: m.summary?.turfName,
        score: m.summary?.scoreLine,
        result: m.summary?.resultLine || null,
        updated: `${istDay(m.updatedAt)}, ${istTime(m.updatedAt)}`,
      })),
    };
  },
});

export const PLAYER_TOOLS = [searchVenues, getVenue, checkAvailability, quotePrice, myBookings, cancellationPreview, rescheduleOptions, myOffers, myLiveMatches];
