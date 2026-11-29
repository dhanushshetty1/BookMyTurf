// Plays thousands of random matches through the same decisions the scoring screen makes,
// and checks the scorer can never get stuck or show broken text.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bowlingTeamIds, CHOOSE_OUT_BATTER, createScorer, createSuperOver, liveFeed, liveOvers, matchScorecard, needs, scoreView,
  type Match, type Scorer,
} from '../engine/index.ts';
import { applyExtra, applyWicket, EXTRA_RUNS, nextPlayerNeed, wicketModesFor, type ExtraKind, type WicketDelivery } from '../flow.ts';
import { buildScoredMatch, type MatchSetupInput } from '../setup.ts';
import { activeMatch, canPlaySuperOver, matchStatus, nameOfFor, scoringTarget, summarize, teamLabel, withActiveMatch, withTeamNames } from '../teams.ts';
import type { ScoredMatch } from '../types.ts';

/** Small seeded PRNG so a failure can be replayed. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const BAD_TEXT = /undefined|NaN|\bnull\b|\[object|Warriors|Hustlers/;

function setupFor(rand: () => number): MatchSetupInput {
  const count = () => 2 + Math.floor(rand() * 10);
  const names = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i + 1}`);
  const shared = rand() < 0.2;
  const overs = 1 + Math.floor(rand() * 5);
  return {
    teams: { Warriors: { name: 'Lions', players: names('L', count()) }, Hustlers: { name: 'Tigers', players: names('T', count()) } },
    sharedPlayer: shared ? 'Sam' : '',
    overs,
    maxOversPerBowler: 1 + Math.floor(rand() * overs),
    tossWinner: rand() < 0.5 ? 'Warriors' : 'Hustlers',
    tossChoice: rand() < 0.5 ? 'Bat' : 'Bowl',
  };
}

function checkViews(record: ScoredMatch, where: string) {
  const m = activeMatch(record);
  const nameOf = nameOfFor(record);
  const view = scoreView(m, nameOf);
  assert.ok(Number.isFinite(view.hero.runs), where);
  matchScorecard(m, nameOf);
  if (m.phase === 'play') liveOvers(m);
  for (const row of liveFeed(m, nameOf, { title: 'Green Park' })) {
    const l = row.line;
    const texts = [l.text, 'title' in l ? l.title : '', 'detail' in l ? l.detail : '', 'score' in l ? l.score : ''];
    for (const t of texts) assert.doesNotMatch(withTeamNames(record, t), BAD_TEXT, `${where}: feed "${t}"`);
  }
  const s = summarize(record);
  for (const t of [s.title, s.scoreLine, s.resultLine]) assert.doesNotMatch(t, BAD_TEXT, `${where}: summary "${t}"`);
}

function playMatch(seed: number) {
  const rand = rng(seed);
  const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)];
  let record = buildScoredMatch(setupFor(rand), { key: 'k', turfName: 'Green Park', courtName: 'Main', startsAt: '', endsAt: '' }, 'u', 1);
  let scorer: Scorer;
  const attach = () => {
    scorer = createScorer(scoringTarget(record), { onChange: (m) => { record = withActiveMatch(record, m); } });
  };
  attach();
  let maxBytes = 0;

  for (let step = 0; step < 6000; step++) {
    const where = `seed ${seed} step ${step}`;
    const before = record;
    const active = activeMatch(record);

    // An app restart: reload the saved JSON and start a fresh scorer.
    if (rand() < 0.02) { record = JSON.parse(JSON.stringify(record)); attach(); }

    // An enabled Undo must always do something.
    if (scorer!.canUndo && rand() < 0.05) {
      const prev = JSON.stringify(scoringTarget(record));
      scorer!.undo();
      assert.notEqual(JSON.stringify(scoringTarget(record)), prev, `${where}: Undo was enabled but changed nothing`);
      continue;
    }

    if (matchStatus(record) === 'done') {
      if (canPlaySuperOver(record) && rand() < 0.8) {
        record = { ...record, superOver: createSuperOver(record.match, (record.superOver?.sequence || 0) + 1) };
        attach();
        continue;
      }
      checkViews(record, where);
      return { bytes: maxBytes, steps: step };
    }

    if (active.phase === 'innings_break') { scorer!.startSecondInnings(); continue; }

    const nameOf = nameOfFor(record);
    const need = nextPlayerNeed(active, nameOf, (side) => teamLabel(record, side === 'batting' ? active.battingTeam : active.battingTeam === 'Warriors' ? 'Hustlers' : 'Warriors'));
    if (need) {
      assert.ok(need.options.length > 0, `${where}: stuck, nobody to pick for ${need.role}`);
      const pid = pick(need.options).id;
      if (need.role === 'bowler') scorer!.selectBowler(pid); else scorer!.selectBatter(need.role, pid);
      assert.notEqual(record, before, `${where}: picking ${need.role} did nothing`);
      continue;
    }
    assert.ok(needs(active).ready, `${where}: no one to pick, yet not ready to score`);

    const view = scoreView(active, nameOf);
    const r = rand();
    if (r < 0.55) {
      scorer!.runs(pick([0, 0, 1, 1, 1, 2, 3, 4, 4, 6]));
    } else if (r < 0.75) {
      const kind = pick<ExtraKind>(['wide', 'noball', 'bye', 'drop']);
      applyExtra(scorer!, kind === 'noball'
        ? { kind, runs: pick(EXTRA_RUNS[kind]), nbRuns: rand() < 0.8 ? 'bat' : 'bye' }
        : kind === 'drop' ? { kind, runs: pick(EXTRA_RUNS[kind]), fielderPid: rand() < 0.7 ? pick(bowlingTeamIds(active)) : null }
          : { kind, runs: pick(EXTRA_RUNS[kind]) });
    } else if (r < 0.97) {
      const delivery = pick<WicketDelivery>(['legal', 'legal', 'legal', 'wide', 'noball']);
      const modes = wicketModesFor(delivery, view);
      if (!modes.length) continue;
      const mode = pick(modes);
      const stumpedOffWide = delivery === 'wide' && mode.id === 'stumped';
      const askWhoIsOut = !stumpedOffWide && view.batters.length === 2 && (mode.id === 'run_out' || CHOOSE_OUT_BATTER.has(mode.id));
      applyWicket(scorer!, active, {
        delivery,
        mode: mode.id,
        fielderPid: mode.needsFielder && rand() < 0.8 ? pick(bowlingTeamIds(active)) : null,
        outPid: askWhoIsOut ? pick(view.batters).pid : null,
        runs: mode.id === 'run_out' ? Math.floor(rand() * 4) : 0,
      });
    } else if (view.canSwap) {
      scorer!.swapStrike();
    } else {
      continue;
    }
    // Everything the pad and sheets offer must be accepted by the engine.
    assert.notEqual(record, before, `${where}: the engine ignored an action the screen offered`);
    maxBytes = Math.max(maxBytes, JSON.stringify(record).length);
    if (step % 7 === 0) checkViews(record, where);
  }
  assert.fail(`seed ${seed}: match did not finish in 6000 steps`);
}

test('random matches never get stuck, and every offered action is accepted', () => {
  let biggest = 0;
  for (let seed = 1; seed <= 1500; seed++) biggest = Math.max(biggest, playMatch(seed).bytes);
  // Saved size stays far below storage limits for short turf games (≤ 5 overs here).
  assert.ok(biggest < 400_000, `largest saved match ${biggest} bytes`);
});

test('a full 20-over match stays a reasonable size to save after every ball', () => {
  const rand = rng(99);
  let record = buildScoredMatch({
    teams: { Warriors: { name: 'Lions', players: Array.from({ length: 11 }, (_, i) => `L${i}`) }, Hustlers: { name: 'Tigers', players: Array.from({ length: 11 }, (_, i) => `T${i}`) } },
    sharedPlayer: '', overs: 20, maxOversPerBowler: 4, tossWinner: 'Warriors', tossChoice: 'Bat',
  }, { key: 'k', turfName: 'Green Park', courtName: 'Main', startsAt: '', endsAt: '' }, 'u', 1);
  const scorer = createScorer(record.match, { onChange: (m: Match) => { record = withActiveMatch(record, m); } });
  let biggest = 0;
  for (let i = 0; i < 2000 && matchStatus(record) === 'live'; i++) {
    const m = activeMatch(record);
    if (m.phase === 'innings_break') { scorer.startSecondInnings(); continue; }
    const need = nextPlayerNeed(m, nameOfFor(record), () => '');
    if (need) {
      const pid = need.options[Math.floor(rand() * need.options.length)].id;
      if (need.role === 'bowler') scorer.selectBowler(pid); else scorer.selectBatter(need.role, pid);
      continue;
    }
    if (rand() < 0.04) scorer.wicket({ mode: 'bowled' }); else scorer.runs([0, 1, 1, 2, 4, 6][Math.floor(rand() * 6)]);
    biggest = Math.max(biggest, JSON.stringify(record).length);
  }
  assert.equal(matchStatus(record), 'done');
  assert.ok(biggest < 1_000_000, `20-over match peaked at ${biggest} bytes`);
  console.log(`20-over match: peak saved size ${(biggest / 1024).toFixed(0)} KB`);
});
