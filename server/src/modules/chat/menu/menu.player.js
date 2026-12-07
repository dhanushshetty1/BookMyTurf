// The player's menu: book a game, bookings, cancel and refunds, offers, venue info, live cricket.
// Every answer comes from the same lookups the AI uses (ctx.tools.call), as the signed-in player.
import { z } from 'zod';
import { bookingWindowDays } from '../../../core/utils/booking-window.js';
import { httpError } from '../../../core/utils/http-error.js';
import * as liveMatchService from '../../live-match/live-match.service.js';
import { normalizeWatchCode } from '../../live-match/live-match.code.js';
import { istDate, istDay, istToUtc } from '../chat.time.js';
import { buildCard } from '../tools/common.tools.js';
import { PLAYER, SPORTS, id, isoDate, searchText, sport, sportName } from '../tools/shared.js';
import {
  cardsOf, chip, defineStep, list, money, named, option, pageParam, screen, textInput, tile,
} from './menu.kit.js';

const DAY_MS = 86_400_000;
const SLOT_CARDS = 4;
const SLOT_LINES = 8;
const DAY_CHIPS = 7;

export const playerHome = (ctx) => {
  const first = String(ctx.user.name || '').trim().split(/\s+/)[0];
  return screen({
    title: 'Assistant',
    text: `${first ? `Hi ${first}! ` : ''}What can I help you with?`,
    options: [
      tile('Book a game', 'p.book', {}, 'book'),
      tile('My bookings', 'p.bookings', { which: 'upcoming' }, 'bookings'),
      tile('Cancel or refund', 'p.cancelMenu', {}, 'refund'),
      tile('Offers', 'p.offers', {}, 'offers'),
      tile('Venues', 'p.venues', { for: 'info' }, 'venues'),
      tile('Live cricket', 'p.live', {}, 'live'),
      tile('Help', 'help', {}, 'help'),
    ],
  });
};

// ── Book a game: sport → venue → free slots (day and time of day are chips there) ──

/** The India dates players can book now: today first. */
const bookableDates = (now) => {
  const today = istToUtc(istDate(now), 12 * 60);
  return Array.from({ length: bookingWindowDays() }, (_, i) => istDate(new Date(today.getTime() + i * DAY_MS)));
};
const dayLabel = (date, now) => {
  const ahead = bookableDates(now).indexOf(date);
  if (ahead === 0) return 'Today';
  if (ahead === 1) return 'Tomorrow';
  return istDay(istToUtc(date, 12 * 60));
};
/** "today", "tomorrow" or "on Sat 12 Dec". */
const onDay = (date, now) => {
  const label = dayLabel(date, now);
  return /^(Today|Tomorrow)$/.test(label) ? label.toLowerCase() : `on ${label}`;
};

export const PARTS = {
  any: { label: 'Any time', words: '' },
  morning: { label: 'Morning', words: 'in the morning', to: '12:00' },
  afternoon: { label: 'Afternoon', words: 'in the afternoon', from: '12:00', to: '17:00' },
  evening: { label: 'Evening', words: 'in the evening', from: '17:00', to: '21:00' },
  night: { label: 'Night', words: 'at night', from: '21:00' },
};
const part = z.enum(Object.keys(PARTS));

const book = defineStep({
  name: 'p.book',
  title: 'Book a game',
  roles: PLAYER,
  run: async (_params, ctx) => {
    const r = await ctx.tools.call('search_venues', {}, ctx);
    const offered = new Set(r.venues.flatMap((v) => v.sports));
    // Every venue has the same one sport: no need to ask.
    if (!r.more && offered.size <= 1) return venuesScreen({ for: 'book', page: 1 }, ctx);
    const sports = r.more ? SPORTS : SPORTS.filter((s) => offered.has(sportName(s)));
    return screen({
      title: 'Book a game',
      text: 'Which sport?',
      options: [...sports.map((s) => option(sportName(s), 'p.venues', { for: 'book', sport: s })), option('Any sport', 'p.venues', { for: 'book' })],
    });
  },
});

const NEXT_FOR = { book: 'p.slots', info: 'p.venue', offers: 'p.venueOffers' };
const VENUES_TITLE = { book: 'Pick a venue', info: 'Venues', offers: 'Offers at a venue' };

const venuesScreen = async ({ for: purpose, sport: type, search, page, date, part: when }, ctx) => {
  const find = (query, p) => ctx.tools.call('search_venues', { query, sport: type, page: p }, ctx);
  const sportWords = type ? ` for ${sportName(type)}` : '';
  const keep = { ...(type ? { sport: type } : {}), ...(purpose === 'book' && date ? { date } : {}), ...(purpose === 'book' && when ? { part: when } : {}) };
  const input = textInput('p.venues', { for: purpose, ...keep }, 'search', 'Search by venue name or area');
  let r = await find(search, page);
  let note = '';
  if (search && !r.venues.length) {
    // Nothing matches the words: show every venue rather than a dead end.
    note = `No venues match "${search}"${sportWords}. `;
    r = await find(undefined, 1);
  }
  if (!r.venues.length) {
    return screen({
      title: VENUES_TITLE[purpose],
      text: `${note}There are no venues${sportWords} yet.`,
      options: type ? [option('Any sport', 'p.venues', { for: purpose })] : [],
    });
  }
  // Booking with only one venue to pick: straight to its free slots.
  if (purpose === 'book' && r.found === 1 && page === 1) {
    return slotsScreen({ turfId: r.venues[0].turfId, date, sport: type, part: when || 'any' }, ctx, { alone: !search || Boolean(note), note });
  }
  const lines = r.venues.map((v) => {
    const bits = [v.area, v.priceFromPerHour != null && `from ${money(v.priceFromPerHour)}/hr`, v.offers[0]].filter(Boolean);
    return `**${v.name}**${bits.length ? ` · ${bits.join(' · ')}` : ''}`;
  });
  const shownSearch = note ? undefined : search;
  return screen({
    title: VENUES_TITLE[purpose],
    text: `${note}${shownSearch ? `Venues matching "${shownSearch}"` : 'Pick a venue'}${sportWords}:\n${list(lines)}`,
    options: [
      ...r.venues.map((v) => option(`${v.name}${v.area ? ` · ${v.area}` : ''}`, NEXT_FOR[purpose], { turfId: v.turfId, ...(purpose === 'book' ? keep : {}) })),
      ...(r.more ? [option('More venues', 'p.venues', { for: purpose, ...keep, ...(shownSearch ? { search: shownSearch } : {}), page: (note ? 1 : page) + 1 })] : []),
    ],
    input,
  });
};

const venues = defineStep({
  name: 'p.venues',
  title: 'Venues',
  roles: PLAYER,
  params: z.object({
    for: z.enum(['book', 'info', 'offers']), sport: sport.optional(), search: searchText.optional(), page: pageParam, date: isoDate.optional(), part: part.optional(),
  }),
  run: (params, ctx) => venuesScreen(params, ctx),
});

/** Free slots from check_availability as one list, by start time. */
const freeEntries = (r, turfId) => (r.open === false ? [] : [
  ...r.courts.flatMap((court) => court.free.map((s) => ({
    at: s.at,
    line: [
      `**${s.time}**`,
      named(court.court, court.sport),
      s.offerPrice != null ? `${money(s.offerPrice)} (was ${money(s.price)})` : money(s.price),
      s.halfCourtOnly ? 'half court only' : s.halfCourt && `half court ${money(s.halfCourt.offerPrice ?? s.halfCourt.price)}`,
    ].filter(Boolean).join(' · '),
    card: { kind: 'SLOTS', turfId, slotId: s.slotId },
  }))),
  ...r.courtSets.flatMap((set) => set.freeTimes.map((t) => ({
    at: t.at,
    line: [
      `**${t.time}**`,
      `${set.name}: any free court (${t.freeCourts} free)`,
      t.offerPrice != null ? `${money(t.offerPrice)} (was ${money(t.price)})` : money(t.price),
    ].join(' · '),
    card: { kind: 'SLOTS', turfId, courtSetId: set.courtSetId, at: t.at },
  }))),
].sort((a, b) => a.at.localeCompare(b.at)));

/**
 * One venue's free slots for a day and time of day. Without a day, the first of the next three
 * days with something free is shown. `alone`: the only venue there is, so no "Another venue".
 */
const slotsScreen = async ({ turfId, date, sport: type, part: when = 'any' }, ctx, { alone = false, note = '' } = {}) => {
  const { from, to, words } = PARTS[when];
  const base = { turfId, ...(type ? { sport: type } : {}) };
  const look = (d) => ctx.tools.call('check_availability', { ...base, date: d, ...(from ? { from } : {}), ...(to ? { to } : {}) }, ctx);
  const dates = bookableDates(ctx.now);
  let day = date;
  let r;
  if (day) {
    r = await look(day);
  } else {
    for (const d of dates.slice(0, 3)) {
      const found = await look(d);
      if (!r) { r = found; day = d; }
      if (freeEntries(found, turfId).length) { r = found; day = d; break; }
    }
  }
  const entries = freeEntries(r, turfId);
  const venueName = r.venue || 'This venue';
  const options = [
    ...dates.slice(0, DAY_CHIPS).map((d) => chip(dayLabel(d, ctx.now), 'p.slots', { ...base, date: d, part: when }, d === day)),
    ...Object.entries(PARTS).map(([key, p]) => chip(p.label, 'p.slots', { ...base, date: day, part: key }, key === when)),
    ...(alone ? [] : [option('Another venue', 'p.venues', { for: 'book', ...(type ? { sport: type } : {}) })]),
    option('Venue info', 'p.venue', { turfId }),
  ];
  const title = r.venue || 'Free slots';
  if (r.open === false) return screen({ title, text: `${note}${r.message}`, options });
  const whenText = `${onDay(day, ctx.now)}${words ? ` ${words}` : ''}`;
  if (!entries.length) {
    return screen({ title, text: `${note}Nothing free at **${venueName}** ${whenText}. Try another day or time below.`, options });
  }
  const hidden = Math.max(0, entries.length - SLOT_LINES) + r.courts.reduce((n, c) => n + (c.moreFree || 0), 0) + r.courtSets.reduce((n, s) => n + (s.moreFree || 0), 0);
  const cards = await cardsOf(buildCard, entries.slice(0, SLOT_CARDS).map((e) => e.card), ctx);
  return screen({
    title,
    text: [
      `${note}Free at **${venueName}** ${whenText}:`,
      list(entries.slice(0, SLOT_LINES).map((e) => e.line)),
      hidden > 0 ? '\nMore times are on the venue page.' : '',
      '\nTap a slot to book it. The booking screen checks it is still free.',
    ].filter(Boolean).join('\n'),
    cards,
    options,
  });
};

const slotsStep = defineStep({
  name: 'p.slots',
  title: 'Free slots',
  roles: PLAYER,
  params: z.object({ turfId: id('venue'), date: isoDate.optional(), sport: sport.optional(), part: part.default('any') }),
  run: (params, ctx) => slotsScreen(params, ctx),
});

// ── My bookings ──────────────────────────────────────────────────────────────

const STATUS_WORDS = { CONFIRMED: 'Confirmed', PENDING: 'Payment pending', CANCELLED: 'Cancelled' };

const bookingsStep = defineStep({
  name: 'p.bookings',
  title: 'My bookings',
  roles: PLAYER,
  params: z.object({ which: z.enum(['upcoming', 'past']).default('upcoming'), for: z.enum(['view', 'cancel']).default('view') }),
  run: async ({ which, for: purpose }, ctx) => {
    const r = await ctx.tools.call('my_bookings', { which }, ctx);
    const games = purpose === 'cancel' ? r.games.filter((g) => g.status !== 'CANCELLED') : r.games;
    const listCard = await cardsOf(buildCard, [{ kind: 'MY_BOOKINGS' }], ctx);
    if (!games.length) {
      const empty = purpose === 'cancel' ? 'You have no upcoming bookings to cancel.'
        : which === 'upcoming' ? 'You have no upcoming games.' : 'You have no past games yet.';
      return screen({
        text: empty,
        options: [option('Book a game', 'p.book'), ...(which === 'upcoming' && purpose === 'view' ? [option('Past games', 'p.bookings', { which: 'past' })] : [])],
      });
    }
    const title = purpose === 'cancel' ? 'Which booking do you want to cancel?' : which === 'upcoming' ? 'Your upcoming games:' : 'Your past games:';
    return screen({
      ...(purpose === 'cancel' ? { title: 'Cancel a booking' } : {}),
      text: `${title}${r.more ? `\n\n${which === 'past' ? 'Older' : 'More'} games are on My bookings.` : ''}`,
      cards: r.more ? listCard : [],
      options: [
        ...games.map((g) => option(`${g.when} · ${g.venue}${g.status === 'CONFIRMED' ? '' : ` (${STATUS_WORDS[g.status] || g.status})`}`,
          purpose === 'cancel' ? 'p.cancelPreview' : 'p.booking', purpose === 'cancel' ? { bookingId: g.bookingId } : { bookingId: g.bookingId, which })),
        ...(which === 'upcoming' && purpose === 'view' ? [option('Past games', 'p.bookings', { which: 'past' })] : []),
      ],
    });
  },
});

/** One of the player's games from my_bookings (upcoming or past). */
const findGame = async (bookingId, which, ctx) => {
  for (const list of which === 'past' ? ['past', 'upcoming'] : ['upcoming', 'past']) {
    const game = (await ctx.tools.call('my_bookings', { which: list }, ctx)).games.find((g) => g.bookingId === bookingId);
    if (game) return { game, upcoming: list === 'upcoming' };
  }
  throw httpError(404, 'That booking was not found. It may be older than the bookings shown here.');
};

const refundLine = (refund) => (refund.amount != null
  ? `Refund: ${refund.state}, ${money(refund.amount)}${refund.refundedOn ? ` on ${refund.refundedOn}. ${refund.bankNote}` : ''}${refund.reference ? ` Refund ref: ${refund.reference}` : ''}`
  : `Refund: ${refund.state}`);

const bookingStep = defineStep({
  name: 'p.booking',
  title: 'Booking',
  roles: PLAYER,
  params: z.object({ bookingId: id('booking'), which: z.enum(['upcoming', 'past']).default('upcoming') }),
  run: async ({ bookingId, which }, ctx) => {
    const { game: g, upcoming } = await findGame(bookingId, which, ctx);
    const lines = [
      `${g.when}`,
      `${g.courts.join(', ')}${g.halfCourt ? ' (half court)' : ''}`,
      g.code && `Booking code: **${g.code}**`,
      `Status: ${STATUS_WORDS[g.status] || g.status}`,
      g.movedFrom && `Rescheduled from ${g.movedFrom}`,
      g.checkedInAt && `Checked in at the gate at ${g.checkedInAt}`,
      g.cancelledBy && `Cancelled by ${g.cancelledBy}${g.venueReason ? `: ${g.venueReason}` : ''}`,
      g.paid > 0 && `Paid: ${money(g.paid)}`,
      g.saved > 0 && `You saved ${money(g.saved)}${g.offer ? ` (${g.offer})` : ''}`,
      g.refund && refundLine(g.refund),
    ].filter(Boolean);
    const cards = await cardsOf(buildCard, [{ kind: 'MY_BOOKINGS', bookingId }], ctx);
    return screen({
      text: `**${g.venue}**${g.area ? `, ${g.area}` : ''}\n${list(lines)}`,
      cards,
      options: upcoming && g.status !== 'CANCELLED'
        ? [
          ...(g.checkedInAt ? [] : [option('Reschedule to another time', 'p.reschedule', { bookingId })]),
          option('How much back if I cancel now?', 'p.cancelPreview', { bookingId }),
          option('Entry pass and check-in', 'help', { topic: 'entry-pass' }),
        ]
        : [],
    });
  },
});

// ── Reschedule: is it allowed → which day → the free times (done on the booking screen) ──

const rescheduleStep = defineStep({
  name: 'p.reschedule',
  title: 'Reschedule',
  roles: PLAYER,
  params: z.object({ bookingId: id('booking'), date: isoDate.optional() }),
  run: async ({ bookingId, date }, ctx) => {
    const dates = bookableDates(ctx.now);
    const r = await ctx.tools.call('reschedule_options', { bookingId, date: date || dates[0] }, ctx);
    const cards = await cardsOf(buildCard, [{ kind: 'MY_BOOKINGS', bookingId }], ctx);
    const help = option('How rescheduling works', 'help', { topic: 'reschedule' });
    if (!r.canMove) {
      return screen({
        text: `${r.reason}.`.replace(/\.\.$/, '.'),
        cards,
        options: [option('How much back if I cancel now?', 'p.cancelPreview', { bookingId }), help],
      });
    }
    const left = r.reschedulesLeft === 1 ? '1 free reschedule left' : `${r.reschedulesLeft} free reschedules left`;
    if (!date) {
      return screen({
        text: `You can move this booking to another free time at the same venue, sport and price (${left}). Which day?`,
        options: dates.map((d) => option(dayLabel(d, ctx.now), 'p.reschedule', { bookingId, date: d })),
      });
    }
    const days = dates.slice(0, DAY_CHIPS).map((d) => chip(dayLabel(d, ctx.now), 'p.reschedule', { bookingId, date: d }, d === date));
    if (!r.freeTimes.length) return screen({ text: `No free time at the same price ${onDay(date, ctx.now)}. Try another day below.`, cards, options: days });
    return screen({
      text: [
        `Free at the same price ${onDay(date, ctx.now)} (${left}):`,
        list(r.freeTimes.slice(0, SLOT_LINES).map((t) => `**${t.time}** · ${t.court}`)),
        '\nTo reschedule, open the booking and tap Reschedule: pick the day and time there. Nothing extra to pay, and your entry pass stays the same.',
      ].join('\n'),
      cards,
      options: days,
    });
  },
});

// ── Cancel and refunds ───────────────────────────────────────────────────────

const cancelMenu = defineStep({
  name: 'p.cancelMenu',
  title: 'Cancel or refund',
  roles: PLAYER,
  run: async () => screen({
    text: 'What do you need?',
    options: [
      option('Cancel a booking', 'p.bookings', { which: 'upcoming', for: 'cancel' }),
      option('Reschedule instead', 'help', { topic: 'reschedule' }),
      option('Where is my refund?', 'p.refunds'),
      option('Refund rules', 'help', { topic: 'refunds' }),
    ],
  }),
});

const cancelPreview = defineStep({
  name: 'p.cancelPreview',
  title: 'Cancel a booking',
  roles: PLAYER,
  params: z.object({ bookingId: id('booking') }),
  run: async ({ bookingId }, ctx) => {
    const r = await ctx.tools.call('cancellation_preview', { bookingId }, ctx);
    const cards = await cardsOf(buildCard, [{ kind: 'MY_BOOKINGS', bookingId }], ctx);
    if (!r.canCancel) return screen({ text: `${r.reason}.`.replace(/\.\.$/, '.'), cards, options: [option('Refund rules', 'help', { topic: 'refunds' })] });
    let text;
    if (!r.paidOnline) text = 'Nothing was paid online for this booking, so cancelling just frees the slot.';
    else if (r.refundAmount >= r.paidOnline) text = `Cancel now and you get a **full refund** of ${money(r.refundAmount)}.`;
    else if (r.refundAmount > 0) text = `Cancel now and you get back **${money(r.refundAmount)}** of the ${money(r.paidOnline)} you paid (${r.refundPercent}%).`;
    else text = `Cancelling now gives **no refund** of the ${money(r.paidOnline)} you paid.`;
    return screen({
      text: `${text}\n\nThe amount can drop as the game gets closer. To cancel, open the booking and tap Cancel: it shows the amount again before you confirm.`,
      cards,
      options: [option('Refund rules', 'help', { topic: 'refunds' })],
    });
  },
});

const refundsStep = defineStep({
  name: 'p.refunds',
  title: 'My refunds',
  roles: PLAYER,
  run: async (_params, ctx) => {
    const [upcoming, past] = await Promise.all(['upcoming', 'past'].map((which) => ctx.tools.call('my_bookings', { which }, ctx)));
    const withRefund = [...upcoming.games, ...past.games].filter((g) => g.refund);
    if (!withRefund.length) {
      return screen({ text: 'None of your recent bookings has a refund. Refunds show here once a paid booking is cancelled.', options: [option('Refund rules', 'help', { topic: 'refunds' })] });
    }
    const delayed = withRefund.some((g) => /delayed/.test(g.refund.state));
    return screen({
      text: [
        'Your refunds:',
        list(withRefund.map((g) => `**${g.venue}**, ${g.when}: ${refundLine(g.refund).replace(/^Refund: /, '')}`)),
        delayed ? '\nA delayed refund is being checked by our team; you don\'t need to do anything.' : '',
      ].join('\n'),
      options: withRefund.slice(0, 6).map((g) => option(`${g.when} · ${g.venue}`, 'p.booking', { bookingId: g.bookingId, which: upcoming.games.includes(g) ? 'upcoming' : 'past' })),
    });
  },
});

// ── Offers and venue info ────────────────────────────────────────────────────

const offerLine = (o) => `**${o.title}**: ${o.summary}${o.conditions ? ` (${o.conditions})` : ''}${o.code ? ` · code **${o.code}**` : ''}`;

const offersStep = defineStep({
  name: 'p.offers',
  title: 'Offers',
  roles: PLAYER,
  run: async (_params, ctx) => {
    const r = await ctx.tools.call('my_offers', {}, ctx);
    // Loyalty rewards: a waiting reward first, then progress towards the next.
    const rewardLine = (w) => (w.unlocked
      ? `**${w.title}** (${w.venue}): unlocked, your next booking gets ${w.reward}`
      : `**${w.title}** (${w.venue}): ${w.playedThisRound} of ${w.everyN} played, then ${w.reward}`);
    const rewards = (r.rewards || []).length ? `\n\nYour loyalty rewards:\n${list(r.rewards.map(rewardLine))}` : '';
    return screen({
      text: (r.offers.length
        ? `Offers you can use at every venue:\n${list(r.offers.map(offerLine))}\n\nCheckout applies the best one automatically.`
        : 'There are no TurfArena-wide offers for you right now. Venues often have their own.') + rewards,
      options: [option('Offers at a venue', 'p.venues', { for: 'offers' }), option('How offers work', 'help', { topic: 'offers' })],
    });
  },
});

async function venueOffersScreen({ turfId }, ctx) {
  const v = await ctx.tools.call('get_venue', { turfId }, ctx);
  const cards = await cardsOf(buildCard, [{ kind: 'VENUE', turfId }], ctx);
  return screen({
    title: 'Venue offers',
    text: v.offers.length ? `Offers at **${v.name}**:\n${list(v.offers.map(offerLine))}` : `**${v.name}** has no offers right now.`,
    cards,
    options: [option('Book here', 'p.slots', { turfId })],
  });
}

const venueOffers = defineStep({
  name: 'p.venueOffers',
  title: 'Venue offers',
  roles: PLAYER,
  params: z.object({ turfId: id('venue') }),
  run: (params, ctx) => venueOffersScreen(params, ctx),
});

const priceText = (p) => `${money(p.pricePerHour)}/hr${p.weekendPricePerHour ? `, weekends ${money(p.weekendPricePerHour)}` : ''}`;

async function venueScreen({ turfId }, ctx) {
  const v = await ctx.tools.call('get_venue', { turfId }, ctx);
  const cards = await cardsOf(buildCard, [{ kind: 'VENUE', turfId }], ctx);
  const details = [
    v.address && `Address: ${v.address}`,
    v.hours && `Hours: ${v.hours}`,
    v.phone && `Phone: ${v.phone}`,
    v.facilities?.length && `Facilities: ${v.facilities.join(', ')}`,
  ].filter(Boolean);
  const courts = [
    ...v.courts.map((c) => `${named(c.name, c.sport)}: ${priceText(c)}${c.halfCourt ? ', half court available' : ''}`),
    ...v.courtSets.map((s) => `${s.name} (${s.sport}, ${s.courts} courts, any free court): ${priceText(s)}`),
  ];
  return screen({
    title: v.name,
    text: [`**${v.name}**${v.area ? `, ${v.area}` : ''}`, list(details), courts.length ? `\n**Courts**\n${list(courts)}` : '', v.offers.length ? `\n${v.offers.length === 1 ? '1 offer' : `${v.offers.length} offers`} here.` : ''].filter(Boolean).join('\n'),
    cards,
    options: [option('Book here', 'p.slots', { turfId }), ...(v.offers.length ? [option('Offers here', 'p.venueOffers', { turfId })] : [])],
  });
}

const venueStep = defineStep({
  name: 'p.venue',
  title: 'Venue',
  roles: PLAYER,
  params: z.object({ turfId: id('venue') }),
  run: (params, ctx) => venueScreen(params, ctx),
});

// ── Live cricket ─────────────────────────────────────────────────────────────

const STATUS_LIVE = { LIVE: 'live', DONE: 'finished' };

const liveStep = defineStep({
  name: 'p.live',
  title: 'Live cricket',
  roles: PLAYER,
  run: async (_params, ctx) => {
    const r = await ctx.tools.call('my_live_matches', {}, ctx);
    const input = textInput('p.watch', {}, 'code', 'Six-character match code', 8);
    if (!r.matches.length) {
      return screen({
        text: 'You haven\'t scored a match yet. Got a code from a friend? Type it below to watch.',
        options: [option('How live scoring works', 'help', { topic: 'live-scoring' })],
        input,
      });
    }
    const cards = await cardsOf(buildCard, r.matches.slice(0, 3).map((m) => ({ kind: 'LIVE_MATCH', code: m.code })), ctx);
    return screen({
      text: `Matches you scored:\n${list(r.matches.map((m) => `**${m.title || 'Match'}**${m.venue ? ` at ${m.venue}` : ''} · ${m.score || 'not started'}${m.result ? ` · ${m.result}` : ''} (${STATUS_LIVE[m.status] || String(m.status).toLowerCase()}, code ${m.code})`))}\n\nTo watch someone else's match, type its code below.`,
      cards,
      input,
    });
  },
});

const watchStep = defineStep({
  name: 'p.watch',
  title: 'Watch a match',
  roles: PLAYER,
  params: z.object({ code: z.string().trim().min(1).max(12) }),
  run: async ({ code }, ctx) => {
    const clean = normalizeWatchCode(code);
    if (!clean) throw httpError(400, 'That doesn\'t look like a match code. Codes have six letters and numbers.');
    // Goes through the watch service so wrong codes count against the same guessing limit.
    await liveMatchService.watchMatch(ctx.user.id, clean);
    const cards = await cardsOf(buildCard, [{ kind: 'LIVE_MATCH', code: clean }], ctx);
    return screen({ text: `Found match **${clean}**. Tap to watch.`, cards });
  },
});

export const PLAYER_STEPS = [
  book, venues, slotsStep, bookingsStep, bookingStep, rescheduleStep, cancelMenu, cancelPreview, refundsStep,
  offersStep, venueOffers, venueStep, liveStep, watchStep,
];
