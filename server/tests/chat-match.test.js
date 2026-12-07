// Typed text → menu step, without AI (server/src/modules/chat/menu/menu.match.js).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayOf, matchText, partOf } from '../src/modules/chat/menu/menu.match.js';

// Monday 7 Dec 2026, 3:30 PM India time.
const now = new Date('2026-12-07T10:00:00Z');
const match = (role, text) => matchText(text, { role, now });

const CASES = {
  USER: [
    ['Find a football turf for tomorrow evening', 'p.venues', { for: 'book', sport: 'FOOTBALL', date: '2026-12-08', part: 'evening' }],
    ['kal shaam cricket', 'p.venues', { for: 'book', sport: 'CRICKET', date: '2026-12-08', part: 'evening' }],
    ['football in Indiranagar tomorrow 7pm', 'p.venues', { for: 'book', sport: 'FOOTBALL', date: '2026-12-08', part: 'evening', search: 'indiranagar' }],
    ['badminton on saturday', 'p.venues', { for: 'book', sport: 'BADMINTON', date: '2026-12-12' }],
    ['book a slot', 'p.venues', { for: 'book' }],
    ['When is my next game?', 'p.bookings', { which: 'upcoming' }],
    ['my past games', 'p.bookings', { which: 'past' }],
    ['cancel my booking', 'p.bookings', { which: 'upcoming', for: 'cancel' }],
    ['where is my refund', 'p.refunds', {}],
    ['How do refunds work?', 'help', { topic: 'refunds' }],
    ['Any offers for me?', 'p.offers', {}],
    ['can I reschedule', 'help', { topic: 'reschedule' }],
    ['what is the address of shetty turf', 'p.venues', { for: 'info', search: 'shetty' }],
    ['watch K7M4QX', 'p.watch', { code: 'K7M4QX' }],
    ['live score', 'p.live', {}],
    ['payment failed but money deducted', 'help', { topic: 'paying' }],
    ['forgot password', 'help', { topic: 'account' }],
    ["I'm not getting notifications", 'help', { topic: 'notifications' }],
    ['refund notification', 'help', { topic: 'notifications' }],
    ['hello', 'home', {}],
    ['help', 'help', {}],
  ],
  OWNER: [
    ['What did I earn this week?', 'o.today', {}],
    ['whats on today', 'o.today', {}],
    ['bookings tomorrow', 'o.list', { date: '2026-12-08' }],
    ['482913', 'o.list', { customer: '482913' }],
    ['cancelled bookings', 'o.list', { status: 'CANCELLED' }],
    ['How do I add a walk-in booking?', 'help', { topic: 'walk-in' }],
    ['How do I block a holiday?', 'help', { topic: 'block-day' }],
    ['create an offer', 'help', { topic: 'create-offer' }],
    ['my offers', 'o.offers', {}],
    ['my venues', 'o.venues', {}],
    ['turn on booking alerts', 'help', { topic: 'notifications' }],
  ],
  ADMIN: [
    ['What needs attention?', 'a.attention', {}],
    ['Show refunds that are stuck', 'a.refunds', {}],
    ['What are the current refund rules?', 'a.settings', {}],
    ['Which venues have no slots?', 'a.venues', { status: 'NO_SLOTS' }],
    ['find booking for rahul', 'a.search', { what: 'booking', search: 'rahul' }],
    ['rahul@example.com', 'a.search', { what: 'person', search: 'rahul@example.com' }],
    ['482913', 'a.search', { what: 'booking', search: '482913' }],
    ['todays numbers', 'a.numbers', {}],
  ],
};

for (const [role, cases] of Object.entries(CASES)) {
  for (const [text, step, params] of cases) {
    test(`match (${role}): "${text}" → ${step}`, () => {
      assert.deepEqual(match(role, text), { step, params });
    });
  }
}

test('match: nothing fits → null (the apps ask the AI)', () => {
  for (const role of ['USER', 'OWNER', 'ADMIN']) {
    assert.equal(match(role, 'qwerty zxcv'), null);
    assert.equal(match(role, '   '), null);
  }
});

test('match: steps stay within the role', () => {
  assert.ok(!match('USER', 'stuck refunds').step.startsWith('a.'));
  assert.equal(match('ADMIN', 'activity log'), null, 'only the super admin has the activity log');
  assert.equal(match('SUPER_ADMIN', 'activity log').step, 'a.activity');
  assert.ok(!match('OWNER', 'my bookings').step.startsWith('p.'));
});

test('match: days and times of day', () => {
  assert.equal(dayOf('today', now), '2026-12-07');
  assert.equal(dayOf('day after tomorrow', now), '2026-12-09');
  assert.equal(dayOf('monday', now), '2026-12-07', 'the same weekday is today');
  assert.equal(dayOf('sunday', now), '2026-12-13');
  assert.equal(dayOf('12th dec', now), '2026-12-12');
  assert.equal(dayOf('jan 3', now), '2027-01-03', 'a date already gone this year is next year');
  assert.equal(dayOf('31 feb', now), null);
  assert.equal(partOf('at 6 am'), 'morning');
  assert.equal(partOf('around 2pm'), 'afternoon');
  assert.equal(partOf('19:30'), 'evening');
  assert.equal(partOf('10 pm'), 'night');
  assert.equal(partOf('anytime'), null);
});
