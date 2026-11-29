import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createScorer, createSuperOver } from '../engine/index.ts';
import { isScoringOpen, openForScoring, scorableBookings } from '../eligibility.ts';
import { creaseSlots, overTicks, runsAxis } from '../flow.ts';
import { buildScoredMatch, defaultBowlerLimit, playerNameProblem, setupProblem, type MatchSetupInput } from '../setup.ts';
import { activeMatch, canPlaySuperOver, matchStatus, resultLine, scoreLine, summarize, withActiveMatch, withTeamNames } from '../teams.ts';
import type { ScoredMatch } from '../types.ts';

const HOUR = 60 * 60 * 1000;
const at = (ms: number) => new Date(ms).toISOString();

const booking = (over: Record<string, unknown> = {}) => ({
  id: 'b1', bookingGroupId: null, bookingStatus: 'CONFIRMED',
  turf: { name: 'Green Park' }, court: { name: 'Main', type: 'CRICKET' },
  slot: { startTimeUTC: at(10 * HOUR), endTimeUTC: at(11 * HOUR) },
  ...over,
});

const input = (over: Partial<MatchSetupInput> = {}): MatchSetupInput => ({
  teams: { Warriors: { name: 'Lions', players: ['Ravi', 'Kiran'] }, Hustlers: { name: 'Tigers', players: ['Arun', 'Vijay'] } },
  sharedPlayer: '', overs: 1, maxOversPerBowler: 1, tossWinner: 'Warriors', tossChoice: 'Bat',
  ...over,
});

const info = { key: 'b1', turfName: 'Green Park', courtName: 'Main', startsAt: at(0), endsAt: at(HOUR) };

/** Drives a record the way the screen does: scorer changes are folded back into the record. */
function drive(start: ScoredMatch) {
  let record = start;
  const attach = () => createScorer(activeMatch(record), { onChange: (m) => { record = withActiveMatch(record, m); } });
  let scorer = attach();
  return {
    get record() { return record; },
    get scorer() { return scorer; },
    superOver() {
      record = { ...record, superOver: createSuperOver(record.match, (record.superOver?.sequence || 0) + 1) };
      scorer = attach();
    },
  };
}

describe('eligibility', () => {
  test('open from 30 minutes before a slot to 30 minutes after it', () => {
    const [b] = scorableBookings([booking()]);
    assert.equal(isScoringOpen(b, 10 * HOUR - 31 * 60 * 1000), false);
    assert.equal(isScoringOpen(b, 10 * HOUR - 30 * 60 * 1000), true);
    assert.equal(isScoringOpen(b, 11 * HOUR + 30 * 60 * 1000), true);
    assert.equal(isScoringOpen(b, 11 * HOUR + 31 * 60 * 1000), false);
  });

  test('only confirmed cricket bookings', () => {
    const now = 10.5 * HOUR;
    assert.equal(openForScoring([booking({ bookingStatus: 'PENDING' })], now).length, 0);
    assert.equal(openForScoring([booking({ bookingStatus: 'CANCELLED' })], now).length, 0);
    assert.equal(openForScoring([booking({ court: { name: 'Five', type: 'FOOTBALL' } })], now).length, 0);
    assert.equal(openForScoring([booking()], now).length, 1);
  });

  test('a multi-slot booking is one match, and a gap between its slots is not open', () => {
    const slots = [
      booking({ id: 'b1', bookingGroupId: 'g', slot: { startTimeUTC: at(10 * HOUR), endTimeUTC: at(11 * HOUR) } }),
      booking({ id: 'b2', bookingGroupId: 'g', slot: { startTimeUTC: at(14 * HOUR), endTimeUTC: at(15 * HOUR) } }),
    ];
    const list = scorableBookings(slots);
    assert.equal(list.length, 1);
    assert.equal(list[0].key, 'g');
    assert.equal(list[0].startsAt, at(10 * HOUR));
    assert.equal(list[0].endsAt, at(15 * HOUR));
    assert.equal(isScoringOpen(list[0], 12.5 * HOUR), false);
    assert.equal(isScoringOpen(list[0], 14.2 * HOUR), true);
  });
});

describe('setup', () => {
  test('valid input passes', () => assert.equal(setupProblem(input()), null));

  test('catches the common mistakes', () => {
    assert.match(setupProblem(input({ teams: { Warriors: { name: 'Lions', players: ['Ravi'] }, Hustlers: { name: 'Tigers', players: ['Arun', 'Vijay'] } } }))!, /at least 2/);
    assert.match(setupProblem(input({ teams: { Warriors: { name: 'lions', players: ['A', 'B'] }, Hustlers: { name: 'Lions ', players: ['C', 'D'] } } }))!, /different names/);
    assert.match(setupProblem(input({ teams: { Warriors: { name: 'Lions', players: ['Ravi', 'Kiran'] }, Hustlers: { name: 'Tigers', players: ['ravi', 'Vijay'] } } }))!, /entered twice/);
    assert.match(setupProblem(input({ tossWinner: null }))!, /toss/);
    assert.match(setupProblem(input({ maxOversPerBowler: 2 }))!, /per bowler/);
    assert.equal(playerNameProblem('  ', []), 'Type a name first.');
    assert.match(playerNameProblem('Ravi', ['ravi'])!, /already/);
  });

  test('a shared player counts for both sides', () => {
    const one = { Warriors: { name: 'Lions', players: ['Ravi'] }, Hustlers: { name: 'Tigers', players: ['Arun'] } };
    assert.notEqual(setupProblem(input({ teams: one })), null);
    assert.equal(setupProblem(input({ teams: one, sharedPlayer: 'Sam' })), null);
    const record = buildScoredMatch(input({ teams: one, sharedPlayer: 'Sam' }), info, 'u1', 1);
    assert.deepEqual(record.match.warriors, ['w1', 's1']);
    assert.deepEqual(record.match.hustlers, ['h1', 's1']);
  });

  test('toss decides who bats first', () => {
    assert.equal(buildScoredMatch(input({ tossWinner: 'Hustlers', tossChoice: 'Bat' }), info, null, 1).match.battingTeam, 'Hustlers');
    assert.equal(buildScoredMatch(input({ tossWinner: 'Hustlers', tossChoice: 'Bowl' }), info, null, 1).match.battingTeam, 'Warriors');
  });

  test('bowler limit is a fifth of the innings', () => {
    assert.equal(defaultBowlerLimit(20), 4);
    assert.equal(defaultBowlerLimit(6), 2);
    assert.equal(defaultBowlerLimit(1), 1);
  });
});

describe('a full match through the screen flow', () => {
  test('scores, finishes with a result in real team names, and summarizes', () => {
    const d = drive(buildScoredMatch(input(), info, 'u1', 1));
    d.scorer.selectBatter('striker', 'w1');
    d.scorer.selectBatter('nonStriker', 'w2');
    d.scorer.selectBowler('h1');
    [4, 6, 0, 1, 0, 2].forEach((r) => d.scorer.runs(r));
    assert.equal(d.record.match.phase, 'innings_break');
    d.scorer.startSecondInnings();
    d.scorer.selectBatter('striker', 'h1');
    d.scorer.selectBatter('nonStriker', 'h2');
    d.scorer.selectBowler('w1');
    for (let i = 0; i < 6; i++) d.scorer.runs(1);
    assert.equal(matchStatus(d.record), 'done');
    assert.equal(resultLine(d.record), 'Lions won by 7 runs');
    assert.equal(scoreLine(d.record), 'Lions 13/0 (1.0) · Tigers 6/0 (1.0)');
    const s = summarize(d.record);
    assert.equal(s.title, 'Lions vs Tigers');
    assert.equal(s.status, 'done');
    assert.equal(withTeamNames(d.record, 'Warriors 13/0, Hustlers need 14'), 'Lions 13/0, Tigers need 14');
  });

  test('undo after the last ball reopens the match', () => {
    const d = drive(buildScoredMatch(input(), info, null, 1));
    d.scorer.selectBatter('striker', 'w1'); d.scorer.selectBatter('nonStriker', 'w2'); d.scorer.selectBowler('h1');
    for (let i = 0; i < 6; i++) d.scorer.runs(0);
    d.scorer.startSecondInnings();
    d.scorer.selectBatter('striker', 'h1'); d.scorer.selectBatter('nonStriker', 'h2'); d.scorer.selectBowler('w1');
    d.scorer.runs(1);
    assert.equal(matchStatus(d.record), 'done');
    d.scorer.undo();
    assert.equal(matchStatus(d.record), 'live');
    assert.equal(resultLine(d.record), '');
  });

  test('a tie goes to a super over, which settles the match', () => {
    const d = drive(buildScoredMatch(input(), info, null, 1));
    d.scorer.selectBatter('striker', 'w1'); d.scorer.selectBatter('nonStriker', 'w2'); d.scorer.selectBowler('h1');
    for (let i = 0; i < 6; i++) d.scorer.runs(1);
    d.scorer.startSecondInnings();
    d.scorer.selectBatter('striker', 'h1'); d.scorer.selectBatter('nonStriker', 'h2'); d.scorer.selectBowler('w1');
    for (let i = 0; i < 6; i++) d.scorer.runs(1);
    assert.equal(d.record.match.result?.winner, 'Tie');
    assert.equal(canPlaySuperOver(d.record), true);

    d.superOver();
    assert.equal(matchStatus(d.record), 'live');
    assert.equal(activeMatch(d.record).superOverMode, true);
    const so = activeMatch(d.record);
    const bat = so.battingTeam === 'Warriors' ? ['w1', 'w2'] : ['h1', 'h2'];
    const bowl = so.battingTeam === 'Warriors' ? 'h1' : 'w1';
    d.scorer.selectBatter('striker', bat[0]); d.scorer.selectBatter('nonStriker', bat[1]); d.scorer.selectBowler(bowl);
    for (let i = 0; i < 6; i++) d.scorer.runs(6);
    d.scorer.startSecondInnings();
    const so2 = activeMatch(d.record);
    const bat2 = so2.battingTeam === 'Warriors' ? ['w1', 'w2'] : ['h1', 'h2'];
    const bowl2 = so2.battingTeam === 'Warriors' ? 'h1' : 'w1';
    d.scorer.selectBatter('striker', bat2[0]); d.scorer.selectBatter('nonStriker', bat2[1]); d.scorer.selectBowler(bowl2);
    for (let i = 0; i < 6; i++) d.scorer.runs(0);
    assert.equal(matchStatus(d.record), 'done');
    assert.match(resultLine(d.record), /^(Lions|Tigers) won by 36 runs \(Super Over\)$/);
    assert.equal(canPlaySuperOver(d.record), false);
  });

  test('ending a super over early keeps the tie', () => {
    const d = drive(buildScoredMatch(input(), info, null, 1));
    d.scorer.selectBatter('striker', 'w1'); d.scorer.selectBatter('nonStriker', 'w2'); d.scorer.selectBowler('h1');
    for (let i = 0; i < 6; i++) d.scorer.runs(0);
    d.scorer.startSecondInnings();
    d.scorer.selectBatter('striker', 'h1'); d.scorer.selectBatter('nonStriker', 'h2'); d.scorer.selectBowler('w1');
    for (let i = 0; i < 6; i++) d.scorer.runs(0);
    d.superOver();
    d.scorer.abandon();
    assert.equal(matchStatus(d.record), 'done');
    assert.equal(d.record.match.result?.winner, 'Tie');
    assert.doesNotMatch(resultLine(d.record), /null/);
  });

  test('ending the main match early saves it as abandoned', () => {
    const d = drive(buildScoredMatch(input(), info, null, 1));
    d.scorer.selectBatter('striker', 'w1'); d.scorer.selectBatter('nonStriker', 'w2'); d.scorer.selectBowler('h1');
    d.scorer.runs(4);
    d.scorer.abandon();
    assert.equal(matchStatus(d.record), 'done');
    assert.equal(canPlaySuperOver(d.record), false);
    assert.match(resultLine(d.record), /abandoned/i);
  });
});

describe('crease rows', () => {
  test('batters keep their rows when the strike changes, a new batter takes the empty row', () => {
    let slots = creaseSlots([], ['w1', 'w2']);
    assert.deepEqual(slots, ['w1', 'w2']);
    slots = creaseSlots(slots, ['w2', 'w1']); // a single: Kiran on strike, listed first
    assert.deepEqual(slots, ['w1', 'w2']);
    slots = creaseSlots(slots, ['w2']); // w1 out, waiting for the next batter
    assert.deepEqual(slots, [null, 'w2']);
    slots = creaseSlots(slots, ['w3', 'w2']);
    assert.deepEqual(slots, ['w3', 'w2']);
    assert.deepEqual(creaseSlots(slots, ['h1', 'h2']), ['h1', 'h2']); // next innings
  });
});

describe('runs per over chart', () => {
  test('the axis tops out at a multiple of 6 with a middle gridline', () => {
    assert.deepEqual(runsAxis(0), { top: 6, ticks: [0, 3, 6] });
    assert.deepEqual(runsAxis(6), { top: 6, ticks: [0, 3, 6] });
    assert.deepEqual(runsAxis(13), { top: 18, ticks: [0, 9, 18] });
    assert.deepEqual(runsAxis(24), { top: 24, ticks: [0, 12, 24] });
  });

  test('over labels: every over when short, else 1, 5, 10 … and the last', () => {
    assert.deepEqual(overTicks(6), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(overTicks(20), [1, 5, 10, 15, 20]);
    assert.deepEqual(overTicks(18), [1, 5, 10, 15, 18]);
    assert.deepEqual(overTicks(16), [1, 5, 10, 16]);
  });
});
