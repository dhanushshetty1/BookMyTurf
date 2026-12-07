// The owner's menu: today, bookings, venues, offers and how-tos. Built only from the owner
// lookups, which never return occupancy, unsold slots, online/walk-in splits or weekly drops.
import { z } from 'zod';
import { OWNER_RECENT_DAYS } from '../../booking/booking.repo.js';
import { daysFromToday, istDate, istDay, istToUtc } from '../chat.time.js';
import { buildCard } from '../tools/common.tools.js';
import { OWNER, isoDate, searchText } from '../tools/shared.js';
import {
  cardsOf, chip, dayText, defineStep, list, money, named, option, pageOf, pageParam, screen, textInput, tile,
} from './menu.kit.js';

const DAY_MS = 86_400_000;
const sectionCard = (section, ctx) => cardsOf(buildCard, [{ kind: 'OWNER_SECTION', section }], ctx);
/** One game. On a one-day list the day is left out of the time; the venue shows when the list spans several. */
const gameLines = (games, day) => {
  const manyVenues = new Set(games.map((g) => g.venue)).size > 1;
  const time = (when) => (day && when.startsWith(`${day}, `) ? when.slice(day.length + 2) : when);
  return games.map((g) => [
    `**${time(g.when)}**`,
    manyVenues && g.venue,
    g.courts.join(', '),
    `${g.customer}${g.walkIn ? ' (walk-in)' : ''}`,
    money(g.amount),
    g.checkedIn && `checked in ${g.checkedIn}`,
    g.status && g.status !== 'CONFIRMED' && (g.cancelledBy
      ? `cancelled by ${g.cancelledBy}${g.reason && g.cancelledBy === 'your venue' ? ` (${g.reason})` : ''}`
      : g.status.toLowerCase()),
  ].filter(Boolean).join(' · '));
};

export const ownerHome = (ctx) => {
  const first = String(ctx.user.name || '').trim().split(/\s+/)[0];
  return screen({
    title: 'Assistant',
    text: `${first ? `Hi ${first}! ` : ''}What would you like to see?`,
    options: [
      tile('Today', 'o.today', {}, 'today'),
      tile('Bookings', 'o.bookings', {}, 'bookings'),
      tile('My venues', 'o.venues', {}, 'venues'),
      tile('Offers', 'o.offers', {}, 'offers'),
      tile('How do I…', 'help', {}, 'help'),
    ],
  });
};

const noVenuesYet = async (ctx) => screen({
  text: 'You haven\'t added a venue yet. Add your venue, courts and prices, then open slots so players can book.',
  cards: await sectionCard('venues', ctx),
  options: [option('How to open slots', 'help', { topic: 'add-slots' })],
});

const today = defineStep({
  name: 'o.today',
  title: 'Today',
  roles: OWNER,
  run: async (_params, ctx) => {
    const r = await ctx.tools.call('owner_today', {}, ctx);
    if (!r.schedule.length) {
      const { venues } = await ctx.tools.call('owner_venues', {}, ctx);
      if (!venues.length) return noVenuesYet(ctx);
    }
    const games = (n) => (n === 1 ? '1 game' : `${n} games`);
    // Only positive or neutral figures: nothing is shown as a zero or a drop.
    const figures = [
      r.today.games > 0 && `${games(r.today.games)} today, earned ${money(r.today.earned)}`,
      r.last7Days.games > 0 && `Last 7 days: ${games(r.last7Days.games)}, earned ${money(r.last7Days.earned)}`,
    ].filter(Boolean);
    return screen({
      text: [
        `**Today, ${dayText(r.date)}**`,
        figures.length ? list(figures) : '',
        r.schedule.length ? `\n**Schedule**\n${list(gameLines(r.schedule.slice(0, 10), dayText(r.date)))}` : 'No games booked for today yet.',
        r.schedule.length > 10 || r.moreGames ? '\nThe full schedule is on Today.' : '',
      ].filter(Boolean).join('\n'),
      cards: await sectionCard('today', ctx),
      options: [
        option('Tomorrow\'s bookings', 'o.list', { date: istDate(new Date(ctx.now.getTime() + DAY_MS)) }),
        option('How to check players in', 'help', { topic: 'gate-check-in' }),
        option('The day board', 'help', { topic: 'day-board' }),
      ],
    });
  },
});

const bookings = defineStep({
  name: 'o.bookings',
  title: 'Bookings',
  roles: OWNER,
  run: async (_params, ctx) => screen({
    text: 'Which bookings?',
    options: [
      chip('Today', 'o.list', { date: istDate(ctx.now) }),
      chip('Tomorrow', 'o.list', { date: istDate(new Date(ctx.now.getTime() + DAY_MS)) }),
      chip('Cancelled', 'o.list', { status: 'CANCELLED' }),
      option('Pick a day', 'o.days'),
      option('How to add a walk-in', 'help', { topic: 'walk-in' }),
    ],
    input: textInput('o.list', {}, 'customer', 'Find by customer name or booking code'),
  }),
});

const days = defineStep({
  name: 'o.days',
  title: 'Pick a day',
  roles: OWNER,
  run: async (_params, ctx) => {
    const noon = istToUtc(istDate(ctx.now), 12 * 60).getTime();
    const label = (offset) => (offset === 0 ? 'Today' : offset === 1 ? 'Tomorrow' : offset === -1 ? 'Yesterday' : istDay(new Date(noon + offset * DAY_MS)));
    const offsets = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7];
    return screen({
      text: 'Pick a day:',
      options: offsets.map((o) => option(label(o), 'o.list', { date: istDate(new Date(noon + o * DAY_MS)) })),
    });
  },
});

const listStep = defineStep({
  name: 'o.list',
  title: 'Bookings',
  roles: OWNER,
  params: z.object({ date: isoDate.optional(), status: z.enum(['CONFIRMED', 'CANCELLED']).optional(), customer: searchText.optional(), page: pageParam }),
  run: async ({ date, status, customer, page }, ctx) => {
    const r = await ctx.tools.call('owner_bookings', { date, status, customer }, ctx);
    const cards = await sectionCard('bookings', ctx);
    if (r.note) return screen({ text: r.note, cards });
    const what = [
      date && (daysFromToday(date, ctx.now) === 0 ? 'today' : `on ${istDay(istToUtc(date, 12 * 60))}`),
      status === 'CANCELLED' && 'cancelled',
      customer && `matching "${customer}"`,
    ].filter(Boolean).join(', ');
    if (!r.games.length) {
      return screen({
        text: `No bookings ${what || 'yet'}.${customer ? ` Only the last ${OWNER_RECENT_DAYS} days and upcoming bookings are searched here.` : ''}`,
        cards,
        options: [option('Pick another day', 'o.days')],
      });
    }
    const { items, more } = pageOf(r.games, page);
    return screen({
      text: `Bookings${what ? ` ${what}` : ''}:\n${list(gameLines(items, date && istDay(istToUtc(date, 12 * 60))))}${!more && r.more ? '\n\nMore are on the Bookings screen.' : ''}`,
      cards,
      options: more ? [option('More', 'o.list', { ...(date ? { date } : {}), ...(status ? { status } : {}), ...(customer ? { customer } : {}), page: page + 1 })] : [],
    });
  },
});

const STATUS_WORDS = { ACTIVE: null, MAINTENANCE: 'under maintenance', INACTIVE: 'hidden from players' };

const venues = defineStep({
  name: 'o.venues',
  title: 'My venues',
  roles: OWNER,
  run: async (_params, ctx) => {
    const { venues: list_ } = await ctx.tools.call('owner_venues', {}, ctx);
    if (!list_.length) return noVenuesYet(ctx);
    const soon = (date) => !date || daysFromToday(date, ctx.now) < 3;
    let needSlots = false;
    const slotsText = (date, label) => (!date ? 'open slots so players can book' : `slots open until ${label}${soon(date) ? ' · open more soon' : ''}`);
    const prices = (c) => `${money(c.pricePerHour)}/hr${c.weekendPricePerHour ? `, weekends ${money(c.weekendPricePerHour)}` : ''}`;
    const blocks = list_.map((v) => {
      const singles = v.courts.filter((c) => !c.set).map((c) => {
        if (c.status !== 'ACTIVE') return `${named(c.name, c.sport)}: paused`;
        needSlots ||= soon(c.lastSlotDate);
        return `${named(c.name, c.sport)}: ${prices(c)} · ${slotsText(c.lastSlotDate, c.slotsUntil)}`;
      });
      // A court set is shown once: its courts share one price; the earliest last slot is what matters.
      const sets = [...new Set(v.courts.filter((c) => c.set).map((c) => c.set))].map((name) => {
        const members = v.courts.filter((c) => c.set === name);
        const active = members.filter((c) => c.status === 'ACTIVE');
        const paused = members.length - active.length;
        const first = [...active].sort((a, b) => String(a.lastSlotDate ?? '').localeCompare(String(b.lastSlotDate ?? '')))[0];
        if (!first) return `${name} (${members.length} courts): paused`;
        needSlots ||= soon(first.lastSlotDate);
        const kind = String(name).toLowerCase().includes(String(first.sport).toLowerCase()) ? 'courts' : `${first.sport} courts`;
        return `${name} (${members.length} ${kind}${paused ? `, ${paused} paused` : ''}): ${prices(first)} · ${slotsText(first.lastSlotDate, first.slotsUntil)}`;
      });
      const courts = [...singles, ...sets];
      const state = STATUS_WORDS[v.status];
      return `**${v.name}**${v.area ? `, ${v.area}` : ''}${state ? ` (${state})` : ''}\n${list(courts.length ? courts : ['No courts yet'])}`;
    });
    return screen({
      text: blocks.join('\n\n'),
      cards: await sectionCard('venues', ctx),
      options: [
        ...(needSlots ? [option('How to open slots', 'help', { topic: 'add-slots' })] : []),
        option('Block a day', 'help', { topic: 'block-day' }),
        option('Change prices', 'help', { topic: 'prices' }),
      ],
    });
  },
});

const offers = defineStep({
  name: 'o.offers',
  title: 'Offers',
  roles: OWNER,
  run: async (_params, ctx) => {
    const r = await ctx.tools.call('owner_offers', {}, ctx);
    const mine = r.offers.map((o) => `**${o.title}** (${o.kind}${o.venue ? `, ${o.venue}` : ''}): ${o.summary} · ${String(o.status).toLowerCase()} · used ${o.bookingsUsed === 1 ? 'once' : `${o.bookingsUsed} times`}${o.code ? ` · code ${o.code}` : ''}`);
    const allowed = r.youMayCreate.filter((k) => k.allowed).map((k) => k.kind);
    return screen({
      text: [
        mine.length ? `Your offers:\n${list(mine)}` : 'You have no offers yet.',
        r.moreOffers ? '\nMore are on the Offers screen.' : '',
        allowed.length ? `\nYou can create: ${allowed.join(', ')}.` : '\nCreating offers is paused by TurfArena right now.',
      ].filter(Boolean).join('\n'),
      cards: await sectionCard('offers', ctx),
      options: [option('How to create an offer', 'help', { topic: 'create-offer' })],
    });
  },
});

export const OWNER_STEPS = [today, bookings, days, listStep, venues, offers];
