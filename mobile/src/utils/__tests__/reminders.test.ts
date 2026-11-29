import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { plannedReminders } from '../reminders.ts';

const HOUR = 3_600_000;
// 29 Nov 2026 08:00 IST
const NOW = Date.parse('2026-11-29T02:30:00.000Z');
const at = (hoursFromNow: number) => new Date(NOW + hoursFromNow * HOUR).toISOString();
const game = (id: string, startH: number, extra: Record<string, unknown> = {}) => ({
  id, bookingStatus: 'CONFIRMED', bookingCode: 'PASS1', turfId: 't1', courtId: 'c1',
  turf: { name: 'Kickoff Arena' }, court: { name: 'Box cricket' },
  slot: { startTimeUTC: at(startH), endTimeUTC: at(startH + 1) },
  ...extra,
});

describe('game reminders', () => {
  test('two hours before and half an hour after a game, with the details', () => {
    const [before, after] = plannedReminders([game('g', 11)], NOW); // 19:00 IST
    assert.equal(before.id, 'game-before:g');
    assert.equal(before.at, NOW + 9 * HOUR);
    assert.equal(before.title, 'Game at 7:00 PM · Kickoff Arena');
    assert.equal(before.body, 'Box cricket · Entry pass PASS1 · Tap for directions');
    assert.deepEqual(before.data, { kind: 'game', bookingKey: 'g' });
    assert.equal(after.id, 'game-after:g');
    assert.equal(after.at, NOW + 12.5 * HOUR);
    assert.equal(after.title, 'Play again at 7:00 PM?');
    assert.deepEqual(after.data, { kind: 'book-again', turfId: 't1', courtId: 'c1', at: '19:00' });
  });

  test('a multi-slot booking is one game: before its first slot, after its last', () => {
    const plan = plannedReminders([
      game('a', 12, { bookingGroupId: 'grp' }),
      game('b', 11, { bookingGroupId: 'grp' }),
    ], NOW);
    assert.deepEqual(plan.map((r) => [r.id, r.at]), [
      ['game-before:grp', NOW + 9 * HOUR],
      ['game-after:grp', NOW + 13.5 * HOUR],
    ]);
  });

  test('no before-reminder for a game booked under two hours ahead; nothing for cancelled or old games', () => {
    assert.deepEqual(plannedReminders([game('soon', 1)], NOW).map((r) => r.id), ['game-after:soon']);
    assert.deepEqual(plannedReminders([game('x', 11, { bookingStatus: 'CANCELLED' })], NOW), []);
    assert.deepEqual(plannedReminders([game('old', -5)], NOW), []);
  });

  test('no "same time next week" once the player already booked that venue again', () => {
    const plan = plannedReminders([game('g', 11), game('next', 11 + 7 * 24)], NOW);
    assert.ok(!plan.some((r) => r.id === 'game-after:g'));
    assert.ok(plan.some((r) => r.id === 'game-after:next'));
  });

  test('only the next two weeks', () => {
    assert.deepEqual(plannedReminders([game('far', 20 * 24)], NOW), []);
  });
});
