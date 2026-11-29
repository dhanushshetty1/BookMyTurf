import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { bookingStatusLabel, featuredGames, gameMoment, inviteMessage, splitBookings } from '../bookings.ts';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-11-26T10:00:00Z');
const booking = (id: string, startH: number, status = 'CONFIRMED') => ({
  id, bookingStatus: status,
  slot: { startTimeUTC: new Date(NOW + startH * HOUR).toISOString(), endTimeUTC: new Date(NOW + (startH + 1) * HOUR).toISOString() },
});

describe('player bookings', () => {
  test('upcoming soonest first (a game in progress included); past and cancelled most recent first', () => {
    const list = [booking('later', 5), booking('now', -0.5), booking('done', -3), booking('cancelled', 2, 'CANCELLED'), booking('soon', 1)];
    const { upcoming, past } = splitBookings(list, NOW);
    assert.deepEqual(upcoming.map((b) => b.id), ['now', 'soon', 'later']);
    assert.deepEqual(past.map((b) => b.id), ['cancelled', 'done']);
  });

  test('status labels only when they say something', () => {
    assert.equal(bookingStatusLabel('CONFIRMED', true), null);
    assert.equal(bookingStatusLabel('CONFIRMED', false), 'Played');
    assert.equal(bookingStatusLabel('CANCELLED', true), 'Cancelled');
    assert.equal(bookingStatusLabel('PENDING', true), 'Payment pending');
    assert.equal(bookingStatusLabel('PARTIALLY_REFUNDED', false), 'Partially refunded');
  });

  test('invite message: one booking', () => {
    assert.equal(inviteMessage({
      venue: 'Shetty Arena', location: 'Mysore', mapsUrl: 'https://maps.example/x',
      times: [{ day: 'Thu, 27 Nov', time: '6:00 PM - 7:00 PM', court: 'Cricket' }], pass: '123456',
    }), [
      'Game on! Join me at Shetty Arena.', '',
      'Thu, 27 Nov · 6:00 PM - 7:00 PM · Cricket', 'Mysore', 'Directions: https://maps.example/x', '',
      'Entry pass: 123456', 'Booked on TurfArena',
    ].join('\n'));
  });

  test('invite message: several times, half court, no map or pass', () => {
    assert.equal(inviteMessage({
      venue: 'Box Park',
      times: [{ day: 'Thu, 27 Nov', time: '6:00 PM - 7:00 PM', court: 'Box 1', half: true }, { day: 'Thu, 27 Nov', time: '7:00 PM - 8:00 PM', court: 'Box 1' }],
    }), [
      'Game on! Join me at Box Park.', '',
      '- Thu, 27 Nov · 6:00 PM - 7:00 PM · Box 1 (half court)', '- Thu, 27 Nov · 7:00 PM - 8:00 PM · Box 1', '',
      'Booked on TurfArena',
    ].join('\n'));
  });

  test('featured games: scorable ones (even just ended) plus the next game, one card per game', () => {
    const justPlayed = booking('played', -1);          // ended at NOW, still in the scoring window
    const next = booking('next', 0.5);
    const nextSecondSlot = { ...booking('next-2', 1.5), bookingGroupId: 'g1' };
    const nextGrouped = { ...next, bookingGroupId: 'g1' };
    const later = booking('later', 5);
    const list = [justPlayed, nextGrouped, nextSecondSlot, later];
    const { upcoming } = splitBookings(list, NOW);
    const featured = featuredGames(list, upcoming, ['played', 'g1']);
    assert.deepEqual(featured.map((b) => b.id), ['played', 'next']);
    // Without scoring, only the next game is featured.
    assert.deepEqual(featuredGames(list, upcoming, []).map((b) => b.id), ['next']);
  });

  test('featured game labels', () => {
    assert.equal(gameMoment(booking('a', -1), NOW), 'Just played');
    assert.equal(gameMoment(booking('b', -0.5), NOW), 'Playing now');
    assert.equal(gameMoment(booking('c', 1), NOW), 'Your next game');
  });
});

describe('book again', () => {
  const at = (iso: string) => iso.slice(11, 16); // tests use UTC "clock" times
  const b = (id: string, start: string, over: Record<string, unknown> = {}) => ({
    id, bookingStatus: 'CONFIRMED', turfId: 't1', courtId: 'c1', turf: { name: 'Shetty' }, court: { name: 'Court 1' },
    slot: { startTimeUTC: start, endTimeUTC: start }, ...over,
  });

  test('picks the venue, court and time booked most often', async () => {
    const { bookAgainTarget } = await import('../bookings.ts');
    const list = [
      b('1', '2026-11-01T19:00:00Z'),
      b('2', '2026-11-08T19:00:00Z'),
      b('3', '2026-11-20T07:00:00Z', { courtId: 'c2', court: { name: 'Court 2' } }),
    ];
    assert.deepEqual(bookAgainTarget(list, at), { turfId: 't1', courtId: 'c1', turfName: 'Shetty', courtName: 'Court 1', time: '19:00' });
  });

  test('a tie goes to the most recent; cancelled bookings and none give null', async () => {
    const { bookAgainTarget } = await import('../bookings.ts');
    const tie = [b('1', '2026-11-01T19:00:00Z'), b('2', '2026-11-20T07:00:00Z', { courtId: 'c2' })];
    assert.equal(bookAgainTarget(tie, at)?.courtId, 'c2');
    assert.equal(bookAgainTarget([b('1', '2026-11-01T19:00:00Z', { bookingStatus: 'CANCELLED' })], at), null);
    assert.equal(bookAgainTarget([], at), null);
  });

  test('last booked court at a venue', async () => {
    const { lastBookedCourtId } = await import('../bookings.ts');
    const list = [b('1', '2026-11-01T19:00:00Z'), b('2', '2026-11-09T19:00:00Z', { courtId: 'c2' }), b('3', '2026-11-12T19:00:00Z', { turfId: 'other' })];
    assert.equal(lastBookedCourtId(list, 't1'), 'c2');
    assert.equal(lastBookedCourtId(list, 'nowhere'), null);
  });
});

describe('calendar span', () => {
  const day = (iso: string) => iso.slice(0, 10);
  const slot = (start: string, end: string) => ({ startTimeUTC: start, endTimeUTC: end });

  test('one event from the first start to the last end of the first day', async () => {
    const { calendarSpan } = await import('../bookings.ts');
    const span = calendarSpan([
      slot('2026-11-30T14:00:00Z', '2026-11-30T14:30:00Z'),
      slot('2026-11-30T13:30:00Z', '2026-11-30T14:00:00Z'),
      slot('2026-12-02T13:30:00Z', '2026-12-02T14:00:00Z'),
    ], day);
    assert.equal(span?.start.toISOString(), '2026-11-30T13:30:00.000Z');
    assert.equal(span?.end.toISOString(), '2026-11-30T14:30:00.000Z');
  });

  test('nothing to add without times', async () => {
    const { calendarSpan } = await import('../bookings.ts');
    assert.equal(calendarSpan([{}], day), null);
  });
});
