import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findByCode, formatMinutes, gameProgress, gameState, splitGames, timeToGo } from '../liveGames.ts';

const NOW = Date.parse('2026-12-01T12:00:00.000Z');
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();
const game = (startMin: number, endMin: number) => ({ startTimeUTC: at(startMin), endTimeUTC: at(endMin) });

test('gameState: finished, live, starting soon and later', () => {
  assert.equal(gameState(game(-60, 0), NOW), 'done'); // ends exactly now
  assert.equal(gameState(game(-30, 30), NOW), 'live');
  assert.equal(gameState(game(0, 60), NOW), 'live'); // starts exactly now
  assert.equal(gameState(game(60, 120), NOW), 'soon'); // exactly an hour away
  assert.equal(gameState(game(61, 120), NOW), 'later');
});

test('splitGames keeps start order within each group', () => {
  const games = [game(-120, -60), game(-10, 50), game(20, 80), game(30, 90), game(200, 260)];
  const groups = splitGames(games, NOW);
  assert.deepEqual(groups.done, [games[0]]);
  assert.deepEqual(groups.live, [games[1]]);
  assert.deepEqual(groups.soon, [games[2], games[3]]);
  assert.deepEqual(groups.later, [games[4]]);
});

test('gameProgress is clamped to 0..1', () => {
  assert.equal(gameProgress(game(-15, 45), NOW), 0.25);
  assert.equal(gameProgress(game(10, 70), NOW), 0);
  assert.equal(gameProgress(game(-90, -30), NOW), 1);
});

test('formatMinutes and timeToGo read naturally', () => {
  assert.equal(formatMinutes(20_000), '1 min');
  assert.equal(formatMinutes(45 * 60_000), '45 min');
  assert.equal(formatMinutes(60 * 60_000), '1 hr');
  assert.equal(formatMinutes(80 * 60_000), '1 hr 20 min');
  assert.equal(timeToGo(game(-10, 20), NOW), '20 min left');
  assert.equal(timeToGo(game(15, 75), NOW), 'in 15 min');
});

test('findByCode ignores spaces and case, and needs a code', () => {
  const games = [{ id: 'a', bookingCode: '145204' }, { id: 'b', bookingCode: 'AB12' }, { id: 'c', bookingCode: null }];
  assert.equal(findByCode(games, ' 145 204 ')?.id, 'a');
  assert.equal(findByCode(games, 'ab12')?.id, 'b');
  assert.equal(findByCode(games, '999999'), undefined);
  assert.equal(findByCode(games, '   '), undefined);
});
