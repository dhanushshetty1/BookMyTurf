import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addWorkingDays, bookingRowStatus, checkInOpen, countdown, entryQrValue, isSingleTime, refundOf, refundTrack, workingDayNumber } from '../bookingMoments.ts';

const game = (startIso: string, extra = {}) => ({
  bookingStatus: 'CONFIRMED',
  slot: { startTimeUTC: startIso, endTimeUTC: new Date(Date.parse(startIso) + 3_600_000).toISOString() },
  ...extra,
});

describe('booking moments', () => {
  it('opens check-in an hour before until the game ends', () => {
    const g = game('2026-12-12T13:30:00Z');
    assert.equal(checkInOpen(g, Date.parse('2026-12-12T12:29:00Z')), false);
    assert.equal(checkInOpen(g, Date.parse('2026-12-12T12:30:00Z')), true);
    assert.equal(checkInOpen(g, Date.parse('2026-12-12T14:30:00Z')), false);
    assert.equal(checkInOpen({ ...g, bookingStatus: 'CANCELLED' }, Date.parse('2026-12-12T13:00:00Z')), false);
  });

  it('labels rows: called off, checked in, moved, played', () => {
    assert.equal(bookingRowStatus({ bookingStatus: 'CANCELLED', cancelledBy: 'VENUE' }, true), 'Called off');
    assert.equal(bookingRowStatus({ bookingStatus: 'CANCELLED', cancelledBy: 'PLAYER' }, true), 'Cancelled');
    assert.equal(bookingRowStatus({ bookingStatus: 'CONFIRMED', checkedInAt: '2026-12-12T13:00:00Z' }, true), 'Checked in');
    assert.equal(bookingRowStatus({ bookingStatus: 'CONFIRMED', rescheduleCount: 1 }, true), 'Moved');
    assert.equal(bookingRowStatus({ bookingStatus: 'CONFIRMED' }, true), null);
    assert.equal(bookingRowStatus({ bookingStatus: 'CONFIRMED', checkedInAt: 'x' }, false), 'Played');
  });

  it('reads the refund from the booking or its checkout', () => {
    assert.deepEqual(refundOf({ bookingGroup: { payment: { amount: 1800, status: 'SUCCESS', refund: { amountPaise: 162000, status: 'PENDING' } } } }),
      { paid: 1800, refund: 1620, state: 'on-its-way', refundedOn: null, startedAt: null, sentAt: null, ref: null });
    assert.equal(refundOf({ payment: { amount: 900, status: 'SUCCESS', refund: { amountPaise: 90000, status: 'PROCESSED', processedAt: '2026-12-12T10:00:00Z' } } }).state, 'refunded');
    assert.equal(refundOf({ payment: { amount: 900, status: 'SUCCESS', refund: { amountPaise: 90000, status: 'FAILED' } } }).state, 'delayed');
    assert.deepEqual(refundOf({}), { paid: 0, refund: 0, state: 'none', refundedOn: null, startedAt: null, sentAt: null, ref: null });
  });

  it('counts bank working days in India time, skipping weekends', () => {
    // Sat 12 Dec 2026, 9:15 AM India time.
    const sat = Date.parse('2026-12-12T03:45:00Z');
    // 7 working days later is Tue 22 Dec (Mon 14 … Tue 22, weekends skipped).
    assert.equal(new Date(addWorkingDays(sat, 7)).toISOString(), '2026-12-22T06:30:00.000Z');
    assert.equal(workingDayNumber(sat, sat), 1);
    assert.equal(workingDayNumber(sat, Date.parse('2026-12-15T10:00:00Z')), 2);
  });

  it('tracks a refund: sending, with the bank, landed', () => {
    const when = (iso: string) => iso.slice(0, 10);
    const base = { paid: 1800, refund: 1620, refundedOn: null, startedAt: '2026-12-12T03:44:00Z', ref: null } as const;
    const sending = refundTrack({ ...base, state: 'on-its-way', sentAt: null }, Date.parse('2026-12-12T04:00:00Z'), when);
    assert.deepEqual(sending.steps.map((s) => s.state), ['done', 'now', 'next', 'next']);
    const sentAt = '2026-12-12T03:45:00Z';
    const withBank = refundTrack({ ...base, state: 'refunded', sentAt, ref: 'rfnd_1' }, Date.parse('2026-12-15T10:00:00Z'), when);
    assert.deepEqual(withBank.steps.map((s) => s.state), ['done', 'done', 'now', 'next']);
    assert.match(withBank.steps[1].detail, /Ref rfnd_1/);
    assert.match(withBank.steps[2].detail, /^Day 2 of 5–7 working days$/);
    const landed = refundTrack({ ...base, state: 'refunded', sentAt }, Date.parse('2026-12-23T10:00:00Z'), when);
    assert.equal(landed.landed, true);
    assert.equal(refundTrack({ ...base, state: 'delayed', sentAt: null }, Date.parse('2026-12-13T00:00:00Z'), when).expectedBy, null);
  });

  it('only single-time bookings can be moved', () => {
    const all = [{ id: 'a', bookingGroupId: 'g' }, { id: 'b', bookingGroupId: 'g' }, { id: 'c', bookingGroupId: 'h' }, { id: 'd' }];
    assert.equal(isSingleTime(all[0], all), false);
    assert.equal(isSingleTime(all[2], all), true);
    assert.equal(isSingleTime(all[3], all), true);
  });

  it('counts down and puts the code in the QR', () => {
    assert.equal(countdown(Date.parse('2026-12-12T13:30:00Z'), Date.parse('2026-12-12T13:20:48Z')), '09:12');
    assert.equal(countdown(Date.parse('2026-12-12T15:30:00Z'), Date.parse('2026-12-12T13:25:00Z')), '2 h 05 m');
    assert.equal(countdown(0, 1), null);
    assert.equal(entryQrValue('145204'), 'turfarena:entry:145204');
  });
});
