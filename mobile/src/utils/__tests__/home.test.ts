import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { openSlotsToday, startsIn, venuesBySport } from '../home.ts';

// 10:00 IST on 26 Nov 2026.
const NOW = Date.parse('2026-11-26T04:30:00Z');
const at = (iso: string) => new Date(iso).toISOString();
const MIN = 60_000;

describe('home dashboard', () => {
  test('open slots today: the server count when sent, else today\'s open slots in the list', () => {
    assert.equal(openSlotsToday({ openSlotsToday: 7, slots: [] }, NOW), 7);
    const court = {
      allowHalfCourtBooking: false,
      slots: [
        { startTimeUTC: at('2026-11-26T03:30:00Z'), status: 'AVAILABLE' }, // 09:00 IST, already gone
        { startTimeUTC: at('2026-11-26T12:30:00Z'), status: 'AVAILABLE' }, // 18:00 IST today
        { startTimeUTC: at('2026-11-26T13:30:00Z'), status: 'BOOKED' },
        { startTimeUTC: at('2026-11-26T19:00:00Z'), status: 'AVAILABLE' }, // 00:30 IST tomorrow
      ],
    };
    assert.equal(openSlotsToday(court, NOW), 1);
  });

  test('venues per sport count each venue once, active courts only', () => {
    const turfs = [
      { courts: [{ status: 'ACTIVE', type: 'BADMINTON' }, { status: 'ACTIVE', type: 'BADMINTON' }, { status: 'ACTIVE', type: 'CRICKET' }] },
      { courts: [{ status: 'INACTIVE', type: 'BADMINTON' }, { status: 'ACTIVE', type: 'FOOTBALL' }] },
    ];
    assert.deepEqual(venuesBySport(turfs), { FOOTBALL: 1, CRICKET: 1, TENNIS: 0, PICKLEBALL: 0, BADMINTON: 1 });
  });

  test('starts in', () => {
    assert.equal(startsIn(NOW + 25 * MIN, NOW + 85 * MIN, NOW), 'In 25 min');
    assert.equal(startsIn(NOW + 190 * MIN, NOW + 250 * MIN, NOW), 'In 3 h 10 min');
    assert.equal(startsIn(NOW - 10 * MIN, NOW + 50 * MIN, NOW), 'Live now');
    assert.equal(startsIn(Date.parse('2026-11-27T12:30:00Z'), Date.parse('2026-11-27T13:30:00Z'), NOW), 'Tomorrow');
    assert.equal(startsIn(Date.parse('2026-11-29T12:30:00Z'), Date.parse('2026-11-29T13:30:00Z'), NOW), '');
  });
});
