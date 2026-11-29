import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { mergeDayAvailability } from '../availability.ts';

// 29 Nov 2026 IST: 18:00 and 19:00 IST are 12:30 and 13:30 UTC; 30 Nov 18:00 IST is 30 Nov 12:30 UTC.
const slot = (id: string, start: string, status = 'AVAILABLE') => ({ id, startTimeUTC: start, endTimeUTC: start, status, price: 1000 });
const turf = () => ({
  id: 't',
  courts: [
    { id: 'c1', slots: [slot('a', '2026-11-29T12:30:00.000Z'), slot('b', '2026-11-29T13:30:00.000Z'), slot('n', '2026-11-30T12:30:00.000Z')] },
    { id: 'c2', slots: [slot('x', '2026-11-29T12:30:00.000Z')] },
  ],
});

describe('merging one day of availability', () => {
  test('replaces that day on the returned courts and keeps other days and courts', () => {
    const before = turf();
    const after = mergeDayAvailability(before, {
      date: '2026-11-29',
      courts: [{ id: 'c1', slots: [slot('a', '2026-11-29T12:30:00.000Z', 'BOOKED'), slot('b', '2026-11-29T13:30:00.000Z')] }],
    });
    assert.notEqual(after, before);
    assert.deepEqual(after.courts[0].slots.map((s: any) => `${s.id}:${s.status}`), ['a:BOOKED', 'b:AVAILABLE', 'n:AVAILABLE']);
    assert.equal(after.courts[1], before.courts[1], 'a court the refresh did not mention is untouched');
  });

  test('a slot gone from the server (deleted or past) goes from the day', () => {
    const after = mergeDayAvailability(turf(), { date: '2026-11-29', courts: [{ id: 'c1', slots: [slot('b', '2026-11-29T13:30:00.000Z')] }] });
    assert.deepEqual(after.courts[0].slots.map((s: any) => s.id), ['b', 'n']);
  });

  test('no change gives back the same turf, so screens do not redraw', () => {
    const before = turf();
    const after = mergeDayAvailability(before, { date: '2026-11-29', courts: [{ id: 'c1', slots: [slot('a', '2026-11-29T12:30:00.000Z'), slot('b', '2026-11-29T13:30:00.000Z')] }] });
    assert.equal(after, before);
  });
});
