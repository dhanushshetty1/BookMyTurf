// Tools for every role: the current platform rules, and buttons that open a screen in the app.
import { z } from 'zod';
import prisma from '../../../core/config/db.js';
import { getPlatformSetting } from '../../../core/config/platform-settings.js';
import { bookingWindowEnd, bookingWindowDays } from '../../../core/utils/booking-window.js';
import { httpError } from '../../../core/utils/http-error.js';
import { describeRefundPolicy, getRefundSteps } from '../../payment/refund-policy.js';
import { OFFER_KINDS, OFFER_KIND_KEYS } from '../../offer/offer.rules.js';
import { getOwnerRulesView } from '../../offer/offer.service.js';
import { normalizeWatchCode } from '../../live-match/live-match.code.js';
import { istDay, istRange, istTime } from '../chat.time.js';
import { defineTool } from './registry.js';
import { ADMINS, EVERYONE, OWNER, PLAYER, courtLabel, id, searchText, sport, sportName } from './shared.js';

const isAdmin = (role) => ADMINS.includes(role);

export const getPolicies = defineTool({
  name: 'get_policies',
  description: 'The platform rules as they are right now: how far ahead slots can be booked, the cancel cutoff, '
    + 'the refund steps, how many free reschedules a booking gets, the kinds of offers (and, for owners and admins, the platform fee and what owners may offer). '
    + 'Use it for any question about rules, refunds or fees. Never answer such numbers from memory: they change.',
  roles: EVERYONE,
  status: 'Checking the current rules…',
  input: z.object({}),
  run: async (_input, { user }) => {
    const cutoffMinutes = getPlatformSetting('playerCancelCutoffMinutes');
    const steps = await getRefundSteps();
    const forPlayers = {
      bookingWindowDays: bookingWindowDays(),
      cancelCutoffMinutes: cutoffMinutes,
      refundPolicy: describeRefundPolicy(steps, cutoffMinutes),
      refundsWhenVenueOrAdminCancels: 'Always a full refund.',
      reschedulesPerBooking: getPlatformSetting('playerReschedulesPerBooking'),
      offerKinds: OFFER_KIND_KEYS.map((kind) => ({ kind, label: OFFER_KINDS[kind].label, how: OFFER_KINDS[kind].help })),
      oneOfferPerBooking: 'A booking gets at most one offer: the one that saves the most.',
    };
    if (user.role === 'USER') return forPlayers;
    const rules = await getOwnerRulesView();
    return {
      ...forPlayers,
      platformFeePercent: getPlatformSetting('platformCommissionPercent'),
      whatOwnersMayOffer: rules.map((r) => ({ kind: r.kind, label: r.label, allowed: r.enabled, maxPercent: r.maxPercent, maxRupeesOff: r.maxAmount })),
      ...(isAdmin(user.role) ? { refundSteps: steps } : {}),
    };
  },
});

// ── Buttons ("cards") ─────────────────────────────────────────────────────────

const OWNER_SECTIONS = { today: 'Today', board: 'Day board', venues: 'My venues', bookings: 'Bookings', offers: 'Offers', profile: 'Profile' };
const ADMIN_SECTIONS = {
  overview: 'Overview', venues: 'Venues', people: 'People', bookings: 'Bookings', payments: 'Payments & refunds',
  offers: 'Offers', settings: 'Settings',
};
const SUPER_ADMIN_SECTIONS = { ...ADMIN_SECTIONS, requests: 'Owner requests', activity: 'Activity log', assistant: 'Assistant' };
const adminSections = (role) => (role === 'SUPER_ADMIN' ? SUPER_ADMIN_SECTIONS : ADMIN_SECTIONS);

const PLAYER_KINDS = ['VENUE', 'SLOTS', 'VENUES', 'MY_BOOKINGS', 'LIVE_MATCH'];
/** Buttons one reply may carry. */
const MAX_CARDS = 4;

const cardInput = (role) => {
  if (role === 'OWNER') {
    return z.object({
      kind: z.literal('OWNER_SECTION'),
      section: z.enum(Object.keys(OWNER_SECTIONS)).describe('Which part of the owner screens to open.'),
    });
  }
  if (isAdmin(role)) {
    return z.object({
      kind: z.literal('ADMIN_SECTION'),
      section: z.enum(Object.keys(adminSections(role))).describe('Which admin section to open.'),
      search: searchText.optional().describe('Optional text to search for in that section (a booking code, email, venue name).'),
    });
  }
  return z.object({
    kind: z.enum(PLAYER_KINDS).describe(
      'VENUE: a venue page (turfId). SLOTS: the booking screen at a slot (turfId, at, and courtId or courtSetId). '
      + 'VENUES: the venue list, optionally searched (search, sport). MY_BOOKINGS: the player\'s bookings, or one (bookingId). '
      + 'LIVE_MATCH: watch a live cricket match (code).',
    ),
    turfId: id('venue').optional(),
    slotId: id('slot').optional().describe('For SLOTS at a single court: the slotId from check_availability.'),
    at: z.iso.datetime({ offset: true }).optional().describe('For SLOTS at a court set: the start time (ISO) from check_availability.'),
    courtId: id('court').optional(),
    courtSetId: id('court set').optional(),
    bookingId: id('booking').optional(),
    code: z.string().max(12).optional().describe('Six-character live match code.'),
    search: searchText.optional(),
    sport: sport.optional(),
  });
};

/** Checks a player button and fills its title from the database (the model never writes labels or links). */
const playerCard = async (input, { user, now }) => {
  const need = (value, field) => { if (!value) throw httpError(400, `${input.kind} needs ${field}.`); return value; };
  const listedTurf = async (turfId) => {
    const turf = await prisma.turf.findFirst({ where: { id: turfId, status: 'ACTIVE' }, select: { id: true, name: true, location: true } });
    if (!turf) throw httpError(404, 'That venue is not open for booking.');
    return turf;
  };
  switch (input.kind) {
    case 'VENUE': {
      const turf = await listedTurf(need(input.turfId, 'turfId'));
      return { kind: 'VENUE', title: turf.name, subtitle: turf.location, params: { turfId: turf.id } };
    }
    case 'SLOTS': {
      const turf = await listedTurf(need(input.turfId, 'turfId'));
      // A slot id fixes the court and the time; otherwise the time (with a court or a court set).
      const slot = input.slotId
        ? await prisma.slot.findFirst({ where: { id: input.slotId, court: { turfId: turf.id } }, select: { id: true, courtId: true, startTimeUTC: true } })
        : null;
      if (input.slotId && !slot) throw httpError(404, 'That slot is not at this venue.');
      if (slot) { input.courtId = slot.courtId; input.courtSetId = undefined; }
      const at = slot ? slot.startTimeUTC : new Date(need(input.at, 'at'));
      if (at <= now) throw httpError(400, 'That slot has already started.');
      if (at >= bookingWindowEnd(now)) throw httpError(400, `Slots can be booked up to ${bookingWindowDays()} days ahead.`);
      let where = null;
      if (input.courtId) {
        const court = await prisma.court.findFirst({ where: { id: input.courtId, turfId: turf.id, status: 'ACTIVE' }, select: { id: true, name: true, type: true } });
        if (!court) throw httpError(404, 'That court is not at this venue.');
        where = courtLabel(court.name, court.type);
      } else if (input.courtSetId) {
        const set = await prisma.courtSet.findFirst({ where: { id: input.courtSetId, turfId: turf.id }, select: { id: true, name: true, type: true } });
        if (!set) throw httpError(404, 'Those courts are not at this venue.');
        where = `${set.name} · any free court`;
      }
      return {
        kind: 'SLOTS',
        title: turf.name,
        subtitle: [`${istDay(at)}, ${istTime(at)}`, where].filter(Boolean).join(' · '),
        params: {
          turfId: turf.id,
          at: at.toISOString(),
          ...(slot ? { slotId: slot.id } : {}),
          ...(input.courtId ? { courtId: input.courtId } : {}),
          ...(input.courtSetId ? { courtSetId: input.courtSetId } : {}),
        },
      };
    }
    case 'VENUES': {
      const subtitle = [input.sport && sportName(input.sport), input.search].filter(Boolean).join(' · ') || 'All venues';
      return { kind: 'VENUES', title: 'Find venues', subtitle, params: { ...(input.search ? { search: input.search } : {}), ...(input.sport ? { sport: input.sport } : {}) } };
    }
    case 'MY_BOOKINGS': {
      if (!input.bookingId) return { kind: 'MY_BOOKINGS', title: 'My bookings', subtitle: 'Upcoming and past games', params: {} };
      const booking = await prisma.booking.findFirst({
        where: { id: input.bookingId, userId: user.id },
        select: { id: true, bookingCode: true, turf: { select: { name: true } }, slot: { select: { startTimeUTC: true, endTimeUTC: true } } },
      });
      if (!booking) throw httpError(404, 'Booking not found.');
      return {
        kind: 'MY_BOOKINGS',
        title: booking.bookingCode ? `Booking ${booking.bookingCode}` : 'Your booking',
        subtitle: `${booking.turf.name} · ${istRange(booking.slot.startTimeUTC, booking.slot.endTimeUTC)}`,
        params: { bookingId: booking.id },
      };
    }
    case 'LIVE_MATCH': {
      const code = normalizeWatchCode(need(input.code, 'code'));
      if (!code) throw httpError(400, 'That is not a valid match code.');
      return { kind: 'LIVE_MATCH', title: 'Watch live match', subtitle: `Code ${code}`, params: { code } };
    }
    default:
      throw httpError(400, 'Unknown button.');
  }
};

/** A checked button for the signed-in account (input as show_action_card takes it). */
export const buildCard = async (input, ctx) => {
  if (ctx.user.role === 'OWNER') {
    if (!OWNER_SECTIONS[input.section]) throw httpError(400, 'Unknown owner section.');
    return { kind: 'OWNER_SECTION', title: OWNER_SECTIONS[input.section], subtitle: null, params: { section: input.section } };
  }
  if (isAdmin(ctx.user.role)) {
    const title = adminSections(ctx.user.role)[input.section];
    if (!title) throw httpError(400, 'Unknown admin section.');
    return {
      kind: 'ADMIN_SECTION',
      title,
      subtitle: input.search ? `Search: ${input.search}` : null,
      params: { section: input.section, ...(input.search ? { search: input.search } : {}) },
    };
  }
  return playerCard({ ...input }, ctx);
};

export const showActionCard = defineTool({
  name: 'show_action_card',
  description: 'Adds a button under your reply that opens the right screen in the app, already filled in. '
    + 'Bookings, cancellations, payments and changes happen there, never in chat: when someone wants to do one, '
    + 'add the button and tell them what to tap. Use ids only from earlier lookups. At most 4 buttons per reply.',
  roles: [...PLAYER, ...OWNER, ...ADMINS],
  status: null,
  input: cardInput,
  run: async (input, ctx) => {
    if (ctx.cards.length >= MAX_CARDS) throw httpError(400, `A reply can carry at most ${MAX_CARDS} buttons.`);
    const card = await buildCard(input, ctx);
    const key = JSON.stringify([card.kind, card.params]);
    if (!ctx.cards.some((c) => JSON.stringify([c.kind, c.params]) === key)) ctx.cards.push(card);
    return { ok: true, shown: { title: card.title, subtitle: card.subtitle } };
  },
});

