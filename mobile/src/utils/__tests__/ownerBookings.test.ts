import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dayLabel, filterBookings, groupByDay, isLive } from '../ownerBookings.ts';

// 12:00 IST on 1 Dec 2026.
const NOW = Date.parse('2026-12-01T06:30:00.000Z');
const HOUR = 3_600_000;
const booking = (id: string, startHours: number, extra: Record<string, unknown> = {}) => ({
  id,
  bookingStatus: 'CONFIRMED',
  isOffline: false,
  user: { name: `Player ${id}` },
  bookingCode: `C${id}`,
  slot: { startTimeUTC: new Date(NOW + startHours * HOUR).toISOString(), endTimeUTC: new Date(NOW + (startHours + 1) * HOUR).toISOString() },
  ...extra,
});

const list = [
  booking('past', -26), // yesterday
  booking('done', -3), // earlier today
  booking('live', -0.5),
  booking('later', 2),
  booking('tomorrow', 24),
  booking('cancelled', 4, { bookingStatus: 'CANCELLED' }),
  booking('walkin', 5, { isOffline: true, guestName: 'Ravi Kumar', user: null }),
];
const ids = (items: { id: string }[]) => items.map((b) => b.id);

test('views pick the right bookings', () => {
  assert.deepEqual(ids(filterBookings(list, { view: 'UPCOMING' }, NOW)), ['live', 'later', 'tomorrow', 'walkin']);
  assert.deepEqual(ids(filterBookings(list, { view: 'TODAY' }, NOW)), ['done', 'live', 'later', 'cancelled', 'walkin']);
  assert.deepEqual(ids(filterBookings(list, { view: 'PAST' }, NOW)), ['past', 'done']);
  assert.deepEqual(ids(filterBookings(list, { view: 'CANCELLED' }, NOW)), ['cancelled']);
  assert.equal(filterBookings(list, { view: 'ALL' }, NOW).length, list.length);
});

test('search matches a walk-in guest name or a booking code; date narrows to one India day', () => {
  assert.deepEqual(ids(filterBookings(list, { view: 'ALL', search: 'ravi' }, NOW)), ['walkin']);
  assert.deepEqual(ids(filterBookings(list, { view: 'ALL', search: 'ctomorrow' }, NOW)), ['tomorrow']);
  assert.deepEqual(ids(filterBookings(list, { view: 'ALL', date: '2026-11-30' }, NOW)), ['past']);
});

test('isLive only for a confirmed booking on court now', () => {
  assert.equal(isLive(booking('x', -0.5), NOW), true);
  assert.equal(isLive(booking('x', -0.5, { bookingStatus: 'CANCELLED' }), NOW), false);
  assert.equal(isLive(booking('x', 0.5), NOW), false);
  assert.equal(isLive(booking('x', -1), NOW), false); // ended exactly now
});

test('groupByDay: soonest day first for upcoming, latest first for past; start order within a day', () => {
  const upcoming = groupByDay(filterBookings(list, { view: 'UPCOMING' }, NOW), 'UPCOMING');
  assert.deepEqual(upcoming.map((g) => g.date), ['2026-12-01', '2026-12-02']);
  assert.deepEqual(ids(upcoming[0].bookings), ['live', 'later', 'walkin']);
  const past = groupByDay(filterBookings(list, { view: 'PAST' }, NOW), 'PAST');
  assert.deepEqual(past.map((g) => g.date), ['2026-12-01', '2026-11-30']);
});

test('dayLabel', () => {
  assert.equal(dayLabel('2026-12-01', NOW), 'Today');
  assert.equal(dayLabel('2026-12-02', NOW), 'Tomorrow');
  assert.equal(dayLabel('2026-11-30', NOW), 'Yesterday');
  assert.equal(dayLabel('2026-12-07', NOW), 'Mon, 7 Dec');
  assert.equal(dayLabel('2027-01-05', NOW), 'Tue, 5 Jan 2027');
});
