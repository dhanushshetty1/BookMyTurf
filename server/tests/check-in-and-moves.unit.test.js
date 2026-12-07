import assert from 'node:assert/strict';
import { test } from 'node:test';
import { entryCodeFrom, visitFor, CHECK_IN_OPENS_MINUTES } from '../src/modules/booking/check-in.repo.js';
import { listPrice, rescheduleProblem } from '../src/modules/booking/reschedule.repo.js';
import { istDayRange, istDateKey } from '../src/core/utils/booking-window.js';

const MIN = 60_000;
const at = (iso) => new Date(iso);
const booking = (start, minutes = 60, extra = {}) => ({
  bookingStatus: 'CONFIRMED',
  slot: { startTimeUTC: at(start), endTimeUTC: new Date(at(start).getTime() + minutes * MIN) },
  ...extra,
});

test('entry codes: the QR prefix, spaces and case are ignored', () => {
  assert.equal(entryCodeFrom('turfarena:entry:145204'), '145204');
  assert.equal(entryCodeFrom(' TurfArena:Entry:145 204 '), '145204');
  assert.equal(entryCodeFrom('ab12cd'), 'AB12CD');
  assert.equal(entryCodeFrom(''), '');
});

test('check-in opens an hour before and covers the rest of that day only', () => {
  // 7 PM and 8 PM IST on 12 Dec, and 7 PM the next day, all on one pass.
  const passes = [booking('2026-12-12T13:30:00Z'), booking('2026-12-12T14:30:00Z'), booking('2026-12-13T13:30:00Z')];
  const tooEarly = visitFor(passes, new Date(at('2026-12-12T13:30:00Z').getTime() - (CHECK_IN_OPENS_MINUTES + 1) * MIN));
  assert.match(tooEarly.problem, /Check-in opens 60 minutes before/);
  assert.match(tooEarly.problem, /12 Dec/);

  const onTime = visitFor(passes, at('2026-12-12T13:20:00Z'));
  assert.equal(onTime.visit.length, 2);

  const secondHour = visitFor(passes, at('2026-12-12T14:45:00Z'));
  assert.equal(secondHour.visit.length, 1);
});

test('check-in refuses cancelled, unpaid and finished passes', () => {
  assert.match(visitFor([booking('2026-12-12T13:30:00Z', 60, { bookingStatus: 'CANCELLED' })], at('2026-12-12T13:30:00Z')).problem, /cancelled/);
  assert.match(visitFor([booking('2026-12-12T13:30:00Z', 60, { bookingStatus: 'PENDING' })], at('2026-12-12T13:30:00Z')).problem, /not paid/);
  assert.match(visitFor([booking('2026-12-12T13:30:00Z')], at('2026-12-12T15:00:00Z')).problem, /already finished/);
});

test('refusals carry a reason code for the gate screens', () => {
  const start = '2026-12-12T13:30:00Z'; // 7 PM IST
  assert.equal(visitFor([booking(start, 60, { bookingStatus: 'CANCELLED' })], at(start)).reason, 'CANCELLED');
  assert.equal(visitFor([booking(start, 60, { bookingStatus: 'PENDING' })], at(start)).reason, 'NOT_PAID');
  assert.equal(visitFor([booking(start)], at('2026-12-12T15:00:00Z')).reason, 'FINISHED');
  const early = visitFor([booking(start)], at('2026-12-12T11:00:00Z'));
  assert.equal(early.reason, 'TOO_EARLY');
  assert.equal(early.opensAt.toISOString(), '2026-12-12T12:30:00.000Z');
  assert.equal(early.canAllowEarly, true);
});

test('early entry lets a player in before check-in opens, on the day of the game only', () => {
  const start = '2026-12-12T13:30:00Z'; // 7 PM IST on 12 Dec
  assert.equal(visitFor([booking(start)], at('2026-12-12T11:00:00Z'), { early: true }).visit.length, 1);
  // The day before (11 Dec, 10 PM IST): still refused, and early entry isn't offered.
  const dayBefore = visitFor([booking(start)], at('2026-12-11T16:30:00Z'), { early: true });
  assert.equal(dayBefore.reason, 'TOO_EARLY');
  assert.equal(dayBefore.canAllowEarly, false);
});

test('a move keeps the full price: what was paid plus what the offer took off', () => {
  assert.equal(listPrice({ totalAmount: 899.5, discountAmount: 100.5 }), 1000);
  assert.equal(listPrice({ totalAmount: 1200 }), 1200);
});

test('who can move a booking, and until when', () => {
  const now = at('2026-12-12T08:00:00Z');
  const ok = { bookingStatus: 'CONFIRMED', rescheduleCount: 0, checkedInAt: null, bookingGroup: { _count: { bookings: 1 } }, slot: { startTimeUTC: at('2026-12-12T13:30:00Z') } };
  assert.equal(rescheduleProblem(ok, now, 1, 0), null);
  assert.match(rescheduleProblem({ ...ok, bookingStatus: 'CANCELLED' }, now, 1, 0), /confirmed/);
  assert.match(rescheduleProblem({ ...ok, bookingGroup: { _count: { bookings: 2 } } }, now, 1, 0), /more than one time/);
  assert.match(rescheduleProblem(ok, now, 0, 0), /turned off/);
  assert.match(rescheduleProblem({ ...ok, rescheduleCount: 1 }, now, 1, 0), /rescheduled once/);
  assert.match(rescheduleProblem({ ...ok, rescheduleCount: 2 }, now, 2, 0), /rescheduled 2 times/);
  assert.match(rescheduleProblem({ ...ok, checkedInAt: now }, now, 1, 0), /checked in/);
  assert.match(rescheduleProblem(ok, at('2026-12-12T13:00:00Z'), 1, 60), /up to 60 minutes before/);
  assert.match(rescheduleProblem(ok, at('2026-12-12T13:31:00Z'), 1, 0), /already started/);
});

test('India days as UTC ranges', () => {
  const { start, end } = istDayRange('2026-12-12');
  assert.equal(start.toISOString(), '2026-12-11T18:30:00.000Z');
  assert.equal(end.toISOString(), '2026-12-12T18:30:00.000Z');
  assert.equal(istDateKey(at('2026-12-11T18:30:00Z')), '2026-12-12');
  assert.equal(istDateKey(at('2026-12-11T18:29:00Z')), '2026-12-11');
});
