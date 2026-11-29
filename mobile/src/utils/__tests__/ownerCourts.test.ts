import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lastSlotDay, slotsStatus } from '../ownerCourts.ts';

// 12:00 IST on Tue 1 Dec 2026.
const NOW = Date.parse('2026-12-01T06:30:00.000Z');
const HOUR = 3_600_000;
const slot = (hoursFromNow: number, status = 'AVAILABLE') => ({ startTimeUTC: new Date(NOW + hoursFromNow * HOUR).toISOString(), status });

test('the last slot still to come, by India day; past and blocked slots are ignored', () => {
  assert.equal(lastSlotDay([{ slots: [slot(-30), slot(5)] }, { slots: [slot(24 * 3 + 2)] }], NOW), '2026-12-04');
  assert.equal(lastSlotDay([{ slots: [slot(24 * 9, 'BLOCKED'), slot(1)] }], NOW), '2026-12-01');
  assert.equal(lastSlotDay([{ slots: [slot(-2)] }, {}], NOW), null);
});

test('names the date; booked slots still count as scheduled', () => {
  assert.deepEqual(slotsStatus([{ slots: [slot(24 * 3, 'BOOKED')] }], NOW), { warn: false, text: 'Slots open until Fri, 4 Dec' });
});

test('warns when slots are missing or about to run out', () => {
  assert.equal(slotsStatus([{ slots: [] }], NOW).warn, true);
  assert.deepEqual(slotsStatus([{ slots: [slot(2)] }], NOW), { warn: true, text: 'Slots run out today: add more to keep taking bookings' });
  assert.equal(slotsStatus([{ slots: [slot(24)] }], NOW).text, 'Slots run out tomorrow: add more to keep taking bookings');
  assert.equal(slotsStatus([{ slots: [slot(48)] }], NOW).text, 'Slots run out on Thu, 3 Dec: add more to keep taking bookings');
});
