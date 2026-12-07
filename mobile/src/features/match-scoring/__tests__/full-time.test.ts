import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createScorer } from '../engine/index.ts';
import { fullTimeOf, fullTimeShareText } from '../fullTime.ts';
import { buildScoredMatch } from '../setup.ts';
import { scoringTarget, withActiveMatch } from '../teams.ts';
import type { ScoredMatch } from '../types.ts';

const record = () => buildScoredMatch({
  teams: { Warriors: { name: 'Strikers', players: ['Rohan', 'Asha'] }, Hustlers: { name: 'Night Owls', players: ['Kiran', 'Dev'] } },
  sharedPlayer: '', overs: 1, maxOversPerBowler: 1, tossWinner: 'Warriors', tossChoice: 'Bat',
}, { key: 'k', turfName: 'Green Park', courtName: 'Pitch 2', startsAt: '', endsAt: '' }, 'u1', 1);

test('full time: totals, the winner, the result and the top performer', () => {
  let r: ScoredMatch = record();
  const scorer = createScorer(scoringTarget(r), { onChange: (m) => { r = withActiveMatch(r, m); } });
  const play = (bat: [string, string], bowl: string, runs: number[]) => {
    scorer.selectBatter('striker', bat[0]); scorer.selectBatter('nonStriker', bat[1]); scorer.selectBowler(bowl);
    runs.forEach((n) => scorer.runs(n));
  };
  assert.equal(fullTimeOf(r), null, 'nothing while the match is on');
  play(['w1', 'w2'], 'h1', [6, 4, 0, 1, 0, 2]);
  scorer.startSecondInnings();
  play(['h1', 'h2'], 'w1', [1, 0, 0, 1, 0, 0]);

  const fullTime = fullTimeOf(r);
  assert.ok(fullTime);
  assert.deepEqual(fullTime.sides.map((s) => [s.name, s.runs, s.won]), [['Strikers', 13, true], ['Night Owls', 2, false]]);
  assert.equal(fullTime.winner, 'Strikers');
  assert.equal(fullTime.tie, false);
  assert.match(fullTime.result, /^Strikers won by 11 runs/);
  assert.equal(fullTime.top?.name, 'Rohan');
  assert.equal(fullTime.top?.line, '11 (4)');
  const text = fullTimeShareText(r, fullTime, 'AB12CD', 'https://turfarena.co.in');
  assert.match(text, /Strikers 13\/0/);
  assert.match(text, /https:\/\/turfarena\.co\.in\/live\/AB12CD/);
});
