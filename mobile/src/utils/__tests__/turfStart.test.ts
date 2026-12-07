import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { initialSelection } from '../turfStart.ts';

// 26 Nov 2026, 10:00 IST.
const NOW = Date.parse('2026-11-26T04:30:00Z');
// IST 19:00 = 13:30 UTC.
const slot = (id: string, utc: string, status = 'AVAILABLE') => ({ id, startTimeUTC: utc, endTimeUTC: utc, status });
const court = (id: string, slots: any[], extra: Record<string, unknown> = {}) => ({ id, name: id, type: 'CRICKET', status: 'ACTIVE', slots, ...extra });

const turf = {
  id: 't1',
  courts: [
    court('c1', [slot('a', '2026-11-26T13:30:00Z', 'BOOKED'), slot('b', '2026-11-27T13:30:00Z'), slot('c', '2026-11-26T11:30:00Z')]),
    court('c2', [slot('d', '2026-11-28T03:30:00Z')]),
  ],
  courtSets: [],
};

describe('turf page start', () => {
  test('requested court beats last booked; last booked beats nothing', () => {
    assert.equal(initialSelection(turf, { requestedCourtId: 'c2', lastCourtId: 'c1', now: NOW }).courtId, 'c2');
    assert.equal(initialSelection(turf, { lastCourtId: 'c2', now: NOW }).courtId, 'c2');
  });

  test('with several courts and no hint, the player picks', () => {
    assert.deepEqual(initialSelection(turf, { now: NOW }), {});
  });

  test('opens on the first date with an open slot', () => {
    assert.equal(initialSelection(turf, { requestedCourtId: 'c1', now: NOW }).date, '2026-11-26');
  });

  test('Book again: the first future day the usual time is free, with that slot picked', () => {
    const start = initialSelection(turf, { requestedCourtId: 'c1', requestedTime: '19:00', now: NOW });
    assert.equal(start.date, '2026-11-27');
    assert.equal(start.slot.id, 'b');
  });

  test('Book again with the time never free: just the court on its first open date', () => {
    const start = initialSelection(turf, { requestedCourtId: 'c1', requestedTime: '06:00', now: NOW });
    assert.equal(start.slot, undefined);
    assert.equal(start.date, '2026-11-26');
  });

  test('a single court opens by itself', () => {
    assert.equal(initialSelection({ id: 't', courts: [court('only', [])] }, { now: NOW }).courtId, 'only');
  });

  test('the assistant\'s button: the exact slot, picked, on its court and date', () => {
    const start = initialSelection(turf, { requestedSlotId: 'd', now: NOW });
    assert.deepEqual([start.courtId, start.date, start.slot.id], ['c2', '2026-11-28', 'd']);
  });

  test('the assistant\'s button for a slot taken since: falls back to the court asked for', () => {
    const start = initialSelection(turf, { requestedSlotId: 'a', requestedCourtId: 'c1', now: NOW });
    assert.equal(start.courtId, 'c1');
    assert.equal(start.slot, undefined);
  });
});
