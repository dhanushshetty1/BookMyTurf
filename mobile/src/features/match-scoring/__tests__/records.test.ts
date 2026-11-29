import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createScorer, createSuperOver } from '../engine/index.ts';
import { matchesToPrune, parseIndex, parseRecord, RECORD_VERSION } from '../records.ts';
import { buildScoredMatch } from '../setup.ts';
import { activeMatch, matchStatus, scoringTarget, withActiveMatch } from '../teams.ts';
import type { MatchSummary, ScoredMatch } from '../types.ts';

const record = () => buildScoredMatch({
  teams: { Warriors: { name: 'Lions', players: ['A', 'B'] }, Hustlers: { name: 'Tigers', players: ['C', 'D'] } },
  sharedPlayer: '', overs: 1, maxOversPerBowler: 1, tossWinner: 'Warriors', tossChoice: 'Bat',
}, { key: 'k', turfName: 'Green Park', courtName: 'Main', startsAt: '', endsAt: '' }, 'u1', 1);

const summary = (id: string, createdAt: string, status: 'live' | 'done'): MatchSummary => ({
  id, userId: 'u', bookingKey: 'k', turfName: 'T', title: 'A vs B', status, scoreLine: '', resultLine: '', createdAt, updatedAt: createdAt,
});

describe('reading saved matches', () => {
  test('a saved match reads back', () => {
    const r = record();
    assert.equal(r.version, RECORD_VERSION);
    assert.deepEqual(parseRecord(JSON.stringify(r)), r);
  });

  test('damaged, unknown-version or wrong-shape data is refused instead of crashing the screen', () => {
    assert.equal(parseRecord(null), null);
    assert.equal(parseRecord('{not json'), null);
    assert.equal(parseRecord('[]'), null);
    assert.equal(parseRecord(JSON.stringify({ ...record(), version: 2 })), null);
    assert.equal(parseRecord(JSON.stringify({ ...record(), match: { phase: 'play' } })), null);
    assert.equal(parseRecord(JSON.stringify({ ...record(), teamNames: null })), null);
    const { version: _v, ...noVersion } = record();
    assert.equal(parseRecord(JSON.stringify(noVersion)), null);
  });

  test('damaged index entries are dropped', () => {
    const good = summary('a', '2026-01-01', 'done');
    assert.deepEqual(parseIndex(JSON.stringify([good, null, { id: 1 }, 'x'])), [good]);
    assert.deepEqual(parseIndex('oops'), []);
    assert.deepEqual(parseIndex(JSON.stringify({})), []);
  });
});

describe('how many matches stay on the phone', () => {
  test('nothing goes while under the limit', () => {
    assert.deepEqual(matchesToPrune([summary('a', '1', 'done')], 3), []);
  });

  test('the oldest finished matches go first, live ones never', () => {
    const index = [
      summary('new', '2026-05-01', 'done'),
      summary('live-old', '2026-01-01', 'live'),
      summary('old', '2026-02-01', 'done'),
      summary('mid', '2026-03-01', 'done'),
    ];
    assert.deepEqual(matchesToPrune(index, 2), ['old', 'mid']);
    assert.deepEqual(matchesToPrune([summary('l1', '1', 'live'), summary('l2', '2', 'live')], 1), []);
  });
});

test('after a finished super over, undo (even after a restart) rewinds the super over, not the main match', () => {
  let r: ScoredMatch = record();
  let scorer = createScorer(scoringTarget(r), { onChange: (m) => { r = withActiveMatch(r, m); } });
  const play = (bat: [string, string], bowl: string, runs: number[]) => {
    scorer.selectBatter('striker', bat[0]); scorer.selectBatter('nonStriker', bat[1]); scorer.selectBowler(bowl);
    runs.forEach((n) => scorer.runs(n));
  };
  play(['w1', 'w2'], 'h1', [1, 1, 1, 1, 1, 1]);
  scorer.startSecondInnings();
  play(['h1', 'h2'], 'w1', [1, 1, 1, 1, 1, 1]);
  assert.equal(r.match.result?.winner, 'Tie');

  r = { ...r, superOver: createSuperOver(r.match, 1) };
  scorer = createScorer(scoringTarget(r), { onChange: (m) => { r = withActiveMatch(r, m); } });
  const so = activeMatch(r);
  const first: [string, string] = so.battingTeam === 'Warriors' ? ['w1', 'w2'] : ['h1', 'h2'];
  const second: [string, string] = so.battingTeam === 'Warriors' ? ['h1', 'h2'] : ['w1', 'w2'];
  play(first, second[0], [4, 0, 0, 0, 0, 0]);
  scorer.startSecondInnings();
  // The chase is won mid-over, so the over's undo snapshots are still saved.
  play(second, first[0], [6]);
  assert.equal(matchStatus(r), 'done');
  assert.match(r.match.result?.margin || '', /Super Over/);
  const mainBefore = JSON.stringify(r.match.inn2);

  // App restart, then Undo on the result screen.
  r = JSON.parse(JSON.stringify(r));
  scorer = createScorer(scoringTarget(r), { onChange: (m) => { r = withActiveMatch(r, m); } });
  assert.equal(scorer.canUndo, true);
  scorer.undo();
  assert.equal(matchStatus(r), 'live');
  assert.equal(activeMatch(r).superOverMode, true, 'the super over is back in play');
  assert.equal(JSON.stringify(r.match.inn2), mainBefore, 'the main match is untouched');
});
