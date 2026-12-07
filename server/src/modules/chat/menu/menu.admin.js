// The admin menu: what needs attention, stuck refunds, finding things, today's numbers, the
// activity log (super admin only, as in the dashboard) and the current rules. Read-only:
// every change happens in the admin dashboard the buttons open.
import { z } from 'zod';
import { buildCard } from '../tools/common.tools.js';
import { ADMINS, searchText } from '../tools/shared.js';
import {
  chip, cardsOf, dayText, defineStep, list, money, option, screen, textInput, tile,
} from './menu.kit.js';

const isSuper = (ctx) => ctx.user.role === 'SUPER_ADMIN';
const sectionCard = (section, ctx, search) => cardsOf(buildCard, [{ kind: 'ADMIN_SECTION', section, ...(search ? { search } : {}) }], ctx);
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const adminHome = (ctx) => screen({
  title: 'Assistant',
  text: 'What do you need?',
  options: [
    tile('Needs attention', 'a.attention', {}, 'attention'),
    tile('Stuck refunds', 'a.refunds', {}, 'refund'),
    tile('Find…', 'a.find', {}, 'search'),
    tile('Today\'s numbers', 'a.numbers', {}, 'numbers'),
    ...(isSuper(ctx) ? [tile('Activity log', 'a.activity', {}, 'activity')] : []),
    tile('Settings & rules', 'a.settings', {}, 'settings'),
    tile('How do I…', 'help', {}, 'help'),
  ],
});

const attention = defineStep({
  name: 'a.attention',
  title: 'Needs attention',
  roles: ADMINS,
  run: async (_params, ctx) => {
    const { needsAttention: a } = await ctx.tools.call('admin_overview', {}, ctx);
    const items = [
      a.refundsNeedingHelp > 0 && { line: count(a.refundsNeedingHelp, 'refund needs', 'refunds need') + ' help', opt: option('Stuck refunds', 'a.refunds') },
      isSuper(ctx) && a.ownerRequests > 0 && { line: count(a.ownerRequests, 'owner request') + ' waiting', card: 'requests' },
      a.venuesWithoutSlots > 0 && { line: count(a.venuesWithoutSlots, 'open venue has', 'open venues have') + ' nothing bookable', opt: option('Venues without slots', 'a.venues', { status: 'NO_SLOTS' }) },
      a.suspendedAccounts > 0 && { line: count(a.suspendedAccounts, 'account is', 'accounts are') + ' suspended', opt: option('Suspended accounts', 'a.people', { status: 'inactive' }) },
    ].filter(Boolean);
    if (!items.length) return screen({ text: 'Nothing needs attention right now.', cards: await sectionCard('overview', ctx) });
    const cards = await cardsOf(buildCard, items.filter((i) => i.card).map((i) => ({ kind: 'ADMIN_SECTION', section: i.card })), ctx);
    return screen({ text: `Needs attention:\n${list(items.map((i) => i.line))}`, cards, options: items.filter((i) => i.opt).map((i) => i.opt) });
  },
});

const REFUND_WORDS = { FAILED: 'failed', RECONCILIATION_REQUIRED: 'needs checking', PENDING: 'pending', PROCESSING: 'processing', PROCESSED: 'refunded' };
const paymentLine = (p) => [
  `**${p.codes.join(', ') || 'Booking'}**`,
  p.venue, p.player && `${p.player}${p.playerEmail ? ` (${p.playerEmail})` : ''}`,
  `paid ${money(p.amount)} ${p.paid}`,
  p.refund && `refund ${money(p.refund.amount)} ${REFUND_WORDS[p.refund.status] || p.refund.status}${p.refund.attempts ? ` after ${count(p.refund.attempts, 'try', 'tries')}` : ''}${p.refund.failure ? `: ${p.refund.failure}` : ''}`,
].filter(Boolean).join(' · ');

const refunds = defineStep({
  name: 'a.refunds',
  title: 'Stuck refunds',
  roles: ADMINS,
  run: async (_params, ctx) => {
    const r = await ctx.tools.call('admin_payments', { status: 'REFUND_ATTENTION' }, ctx);
    const cards = await sectionCard('payments', ctx);
    if (!r.total) return screen({ text: 'No refunds are stuck. Razorpay has completed or is still retrying every refund.', cards });
    return screen({
      text: `${count(r.total, 'refund needs', 'refunds need')} help:\n${list(r.payments.map(paymentLine))}${r.total > r.shown ? '\n\nThe rest are in Payments.' : ''}`,
      cards,
      options: [option('How to settle a refund', 'help', { topic: 'stuck-refund' })],
    });
  },
});

const FIND = {
  booking: { label: 'A booking', placeholder: 'Booking code, player name or email, venue', tool: 'admin_find_bookings', section: 'bookings' },
  person: { label: 'A person', placeholder: 'Name, email or phone', tool: 'admin_find_accounts', section: 'people' },
  venue: { label: 'A venue', placeholder: 'Venue name, area or owner', tool: 'admin_venues', section: 'venues' },
  payment: { label: 'A payment or refund', placeholder: 'Booking code or player email', tool: 'admin_payments', section: 'payments' },
};

const find = defineStep({
  name: 'a.find',
  title: 'Find',
  roles: ADMINS,
  run: async () => screen({ text: 'What are you looking for?', options: Object.entries(FIND).map(([what, f]) => option(f.label, 'a.search', { what })) }),
});

const accountLine = (a) => `**${a.name}** (${a.email}) · ${a.role.toLowerCase().replace('_', ' ')} · ${a.state} · joined ${a.joined}${a.venues ? ` · ${count(a.venues, 'venue')}` : ''}${a.bookings ? ` · ${count(a.bookings, 'booking')}` : ''}`;
const venueLine = (v) => `**${v.name}**${v.area ? `, ${v.area}` : ''} · ${v.status.toLowerCase()} · owner ${v.owner || 'unknown'}${v.ownerActive === false ? ' (suspended)' : ''} · ${count(v.courts, 'court')}`;
const bookingLine = (b) => `**${b.code}** · ${b.venue} · ${b.when} · ${b.player || 'Guest'}${b.walkIn ? ' (walk-in)' : ''} · ${b.status.toLowerCase()} · ${money(b.amount)}${b.refund ? ` · refund ${REFUND_WORDS[b.refund] || b.refund}` : ''}`;
const LINES = { booking: (r) => r.bookings.map(bookingLine), person: (r) => r.accounts.map(accountLine), venue: (r) => r.venues.map(venueLine), payment: (r) => r.payments.map(paymentLine) };

const search = defineStep({
  name: 'a.search',
  title: 'Find',
  roles: ADMINS,
  params: z.object({ what: z.enum(Object.keys(FIND)), search: searchText.optional() }),
  run: async ({ what, search: text }, ctx) => {
    const f = FIND[what];
    const input = textInput('a.search', { what }, 'search', f.placeholder);
    if (!text) return screen({ text: `Type what to search for (${f.placeholder.toLowerCase()}).`, input });
    const r = await ctx.tools.call(f.tool, { search: text }, ctx);
    const cards = await sectionCard(f.section, ctx, text);
    if (!r.total) return screen({ text: `Nothing found for "${text}".`, cards, input });
    return screen({
      text: `${count(r.total, 'result')} for "${text}":\n${list(LINES[what](r))}${r.total > r.shown ? '\n\nOpen the section to see them all.' : ''}`,
      cards,
      input,
    });
  },
});

const venuesStep = defineStep({
  name: 'a.venues',
  title: 'Venues',
  roles: ADMINS,
  params: z.object({ status: z.enum(['NO_SLOTS', 'MAINTENANCE', 'INACTIVE']) }),
  run: async ({ status }, ctx) => {
    const r = await ctx.tools.call('admin_venues', { status }, ctx);
    const words = { NO_SLOTS: 'open but with nothing bookable', MAINTENANCE: 'under maintenance', INACTIVE: 'hidden' };
    return screen({
      text: r.total ? `Venues ${words[status]}:\n${list(r.venues.map(venueLine))}${r.total > r.shown ? '\n\nThe rest are in Venues.' : ''}` : `No venues are ${words[status]}.`,
      cards: await sectionCard('venues', ctx),
    });
  },
});

const people = defineStep({
  name: 'a.people',
  title: 'Accounts',
  roles: ADMINS,
  params: z.object({ status: z.enum(['inactive', 'deleted']) }),
  run: async ({ status }, ctx) => {
    const r = await ctx.tools.call('admin_find_accounts', { status }, ctx);
    const words = status === 'inactive' ? 'suspended' : 'deleted';
    return screen({
      text: r.total ? `Accounts ${words}:\n${list(r.accounts.map(accountLine))}${r.total > r.shown ? '\n\nThe rest are in People.' : ''}` : `No accounts are ${words}.`,
      cards: await sectionCard('people', ctx),
      options: [option('Suspend or help an account', 'help', { topic: 'accounts' })],
    });
  },
});

const numbers = defineStep({
  name: 'a.numbers',
  title: 'Today\'s numbers',
  roles: ADMINS,
  run: async (_params, ctx) => {
    const r = await ctx.tools.call('admin_overview', {}, ctx);
    const t = r.totals;
    return screen({
      text: [
        `**Today, ${dayText(r.date)}**`,
        list([`${count(r.today.gamesPlayed, 'game')} played, worth ${money(r.today.gameValue)}`, `${count(r.today.bookingsMade, 'booking')} made`, `${count(r.today.newPlayers, 'new player')}`]),
        '\n**Last 7 days** (bookings made)',
        list(r.last7Days.map((d) => `${dayText(d.day)}: ${count(d.bookingsMade, 'booking')}, ${money(d.value)}`)),
        '\n**All time**',
        list([`${count(t.players, 'player')}, ${count(t.owners, 'owner')}`, `${count(t.venues, 'venue')} (${t.activeVenues} open)`, `${count(t.bookings, 'booking')} worth ${money(t.bookingValue)}`]),
      ].join('\n'),
      cards: await sectionCard('overview', ctx),
    });
  },
});

const TYPES = { VENUE: 'Venues', COURT: 'Courts', ACCOUNT: 'Accounts', BOOKING: 'Bookings', REFUND: 'Refunds', OWNER_REQUEST: 'Owner requests', SETTINGS: 'Settings' };

const activity = defineStep({
  name: 'a.activity',
  title: 'Activity log',
  roles: ['SUPER_ADMIN'],
  params: z.object({ type: z.enum(Object.keys(TYPES)).optional() }),
  run: async ({ type }, ctx) => {
    const r = await ctx.tools.call('admin_activity', { ...(type ? { type } : {}) }, ctx);
    return screen({
      text: r.total ? `Latest ${type ? `${TYPES[type].toLowerCase()} ` : ''}changes:\n${list(r.entries.map((e) => `${e.when} · **${e.admin}**: ${e.what}`))}` : 'No changes logged yet.',
      cards: await sectionCard('activity', ctx),
      options: Object.entries(TYPES).map(([key, label]) => chip(label, 'a.activity', { type: key }, key === type)),
    });
  },
});

const settings = defineStep({
  name: 'a.settings',
  title: 'Settings & rules',
  roles: ADMINS,
  run: async (_params, ctx) => {
    const r = await ctx.tools.call('admin_settings', {}, ctx);
    const rules = r.ownerOfferRules.map((k) => `${k.kind}: ${k.allowed ? [k.maxPercent != null && `up to ${k.maxPercent}%`, k.maxRupeesOff != null && `at most ${money(k.maxRupeesOff)}`].filter(Boolean).join(', ') || 'allowed' : 'not allowed'}`);
    return screen({
      text: [
        '**Settings**',
        list(r.settings.map((s) => `${s.setting}: ${s.value}${s.isDefault ? ' (default)' : ''}`)),
        '\n**Refunds when a player cancels**',
        list(r.refundPolicy),
        '\n**What owners may offer**',
        list(rules),
      ].join('\n'),
      cards: await sectionCard('settings', ctx),
      options: [option('How to change these', 'help', { topic: 'change-rules' })],
    });
  },
});

export const ADMIN_STEPS = [attention, refunds, find, search, venuesStep, people, numbers, activity, settings];
