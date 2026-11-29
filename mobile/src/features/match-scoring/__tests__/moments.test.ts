import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createScorer, scoreView, type Match, type Scorer } from '../engine/index.ts';
import { ballsRecorded, momentForBall, momentLabel, pinnedNotice, type MatchMoment } from '../moments.ts';
import { buildScoredMatch } from '../setup.ts';
import { nameOfFor } from '../teams.ts';

const info = { key: 'b1', turfName: 'Green Park', courtName: 'Main', startsAt: new Date(0).toISOString(), endsAt: new Date(3600000).toISOString() };
const record = buildScoredMatch({
  teams: {
    Warriors: { name: 'Lions', players: ['Ravi', 'Kiran', 'Sam', 'Dev', 'Ali'] },
    Hustlers: { name: 'Tigers', players: ['Arun', 'Vijay'] },
  },
  sharedPlayer: '', overs: 20, maxOversPerBowler: 10, tossWinner: 'Warriors', tossChoice: 'Bat',
}, info, 'u1', 1);
const nameOf = nameOfFor(record);

/** A scorer at the crease (Ravi on strike, Kiran at the other end, Vijay bowling) that reports each ball's moment. */
function setup() {
  let match: Match = record.match;
  const scorer: Scorer = createScorer(match, { onChange: (m) => { match = m; } });
  scorer.selectBatter('striker', 'w1');
  scorer.selectBatter('nonStriker', 'w2');
  scorer.selectBowler('h2');
  /** Runs one scorer action and returns the moment for it. */
  const play = (action: (s: Scorer) => void): MatchMoment | null => {
    const before = match;
    action(scorer);
    return momentForBall(before, match, nameOf);
  };
  return { scorer, play, get match() { return match; } };
}

describe('match moments', () => {
  test('a six and a four name the batter and their score', () => {
    const s = setup();
    assert.equal(s.play((x) => x.runs(1)), null);
    s.play((x) => x.runs(1)); // Ravi back on strike
    const six = s.play((x) => x.runs(6));
    assert.deepEqual(six, { kind: 'six', kicker: 'BOUNDARY', headline: 'SIX', detail: 'Ravi · 7 (2)', freeHit: false });
    assert.equal(s.play((x) => x.runs(4))?.detail, 'Ravi · 11 (3)');
    assert.equal(s.play((x) => x.runs(4))?.kind, 'four');
  });

  test('the strike change at the end of an over does not change who hit the boundary', () => {
    const s = setup();
    for (let i = 0; i < 5; i++) s.play((x) => x.runs(0));
    const six = s.play((x) => x.runs(6)); // last ball: strike swaps over the end of the over
    assert.equal(six?.detail, 'Ravi · 6 (6)');
  });

  test('no splash for dots, singles, wides, byes and bowler or batter changes', () => {
    const s = setup();
    assert.equal(s.play((x) => x.runs(0)), null);
    assert.equal(s.play((x) => x.wide(4)), null);
    assert.equal(s.play((x) => x.byes(4)), null);
    assert.equal(s.play((x) => x.swapStrike()), null);
  });

  test('wickets: caught, bowled and the kicker for the mode', () => {
    const s = setup();
    const caught = s.play((x) => x.wicket({ mode: 'caught', fielderPid: 'h1' }));
    assert.deepEqual(caught, { kind: 'wicket', kicker: 'WICKET · CAUGHT', headline: 'OUT!', detail: 'Ravi · c Arun b Vijay', freeHit: false });
    s.scorer.selectBatter('striker', 'w3');
    const bowled = s.play((x) => x.wicket({ mode: 'bowled' }));
    assert.deepEqual(bowled, { kind: 'bowled', kicker: 'WICKET', headline: 'BOWLED', detail: 'Sam · b Vijay', freeHit: false });
    s.scorer.selectBatter('striker', 'w4');
    // Third wicket in a row for Vijay: the hat-trick wins over "bowled".
    const hatTrick = s.play((x) => x.wicket({ mode: 'bowled' }));
    assert.equal(hatTrick?.kind, 'hatTrick');
    assert.equal(hatTrick?.kicker, '3 IN 3');
    assert.equal(hatTrick?.detail, 'Vijay · 3-0 (0.3)');
    assert.equal(hatTrick?.strip, 'RAVI · SAM · DEV');
  });

  test('a run out names the fielder and is a plain wicket', () => {
    const s = setup();
    const m = s.play((x) => x.wicket({ mode: 'run_out', fielderPid: 'h1', outPid: 'w2' }));
    assert.equal(m?.kind, 'wicket');
    assert.equal(m?.kicker, 'WICKET · RUN OUT');
    assert.equal(m?.detail, 'Kiran · run out (Arun)');
  });

  test('a no-ball splashes with free hit next; a boundary off the free hit carries the tag', () => {
    const s = setup();
    const nb = s.play((x) => x.noBall(0));
    assert.deepEqual(nb, {
      kind: 'noBall', kicker: 'EXTRA · +1', headline: 'NO BALL', detail: 'Vijay · 1 run to the total', freeHit: false, strip: 'FREE HIT NEXT BALL',
    });
    const view = scoreView(s.match, nameOf);
    assert.deepEqual(pinnedNotice(s.match, view, nameOf), { kind: 'freeHit' });
    const six = s.play((x) => x.runs(6));
    assert.equal(six?.kind, 'six');
    assert.equal(six?.freeHit, true);
    assert.equal(pinnedNotice(s.match, scoreView(s.match, nameOf), nameOf), null);
  });

  test('a six off a no-ball is a boundary, not a no-ball card', () => {
    const s = setup();
    const m = s.play((x) => x.noBall(6));
    assert.equal(m?.kind, 'six');
    assert.equal(m?.kicker, 'BOUNDARY · NO BALL');
  });

  test('a batter fifty outranks the boundary that reached it, and a partnership fifty rides along as a strip', () => {
    const s = setup();
    for (let i = 0; i < 8; i++) s.play((x) => x.runs(6)); // 48; strike swaps each over end
    // Ravi faced balls 1–6 (36), Kiran 7–8 (12). Kiran is on strike.
    assert.equal(s.match.striker, 'w2');
    s.play((x) => x.runs(1)); // Kiran's single: Ravi on strike, stand 49
    const m = s.play((x) => x.runs(6)); // Ravi 42 off 7, stand 55
    assert.equal(m?.kind, 'six');
    assert.equal(m?.strip, '50 PARTNERSHIP · RAVI & KIRAN');
    s.play((x) => x.runs(4)); // 46 off 8
    const fifty = s.play((x) => x.runs(4)); // 50 off 9
    assert.equal(fifty?.kind, 'fifty');
    assert.deepEqual(fifty?.beside, ['FIFTY', 'UP']);
    assert.equal(fifty?.detail, 'Ravi · 50 (9) · 2×4 7×6');
  });

  test('a partnership milestone on a quiet ball is its own card', () => {
    const s = setup();
    for (let i = 0; i < 24; i++) s.play((x) => x.runs(2)); // 48 together, no batter near 50
    const m = s.play((x) => x.runs(2));
    assert.equal(m?.kind, 'partnership');
    assert.equal(m?.headline, '50');
    assert.deepEqual(m?.beside, ['RUN', 'STAND']);
  });

  test('centuries and bigger use their own cards', () => {
    const s = setup();
    const kinds: string[] = [];
    // Ravi alone on strike: 5 sixes then a single keeps him facing the next over too.
    for (let over = 0; over < 10; over++) {
      for (let i = 0; i < 5; i++) {
        const m = s.play((x) => x.runs(6));
        if (m?.kind === 'fifty' || m?.kind === 'century' || m?.kind === 'bigScore') kinds.push(`${m.kind}:${m.headline}`);
      }
      s.play((x) => x.runs(1));
      if (s.match.phase !== 'play') break;
    }
    assert.deepEqual(kinds.slice(0, 4), ['fifty:50', 'century:100', 'bigScore:150', 'bigScore:200']);
  });

  test('undo is not a new ball', () => {
    const s = setup();
    s.play((x) => x.runs(6));
    const undone = s.play((x) => x.undo());
    assert.equal(undone, null);
    assert.equal(ballsRecorded(s.match), 0);
  });

  test('a bowler on a hat-trick is pinned until the next ball', () => {
    const s = setup();
    s.play((x) => x.wicket({ mode: 'bowled' }));
    s.scorer.selectBatter('striker', 'w3');
    s.play((x) => x.wicket({ mode: 'lbw' }));
    s.scorer.selectBatter('striker', 'w4');
    assert.deepEqual(pinnedNotice(s.match, scoreView(s.match, nameOf), nameOf), { kind: 'hatTrick', bowler: 'Vijay' });
    s.play((x) => x.runs(0));
    assert.equal(pinnedNotice(s.match, scoreView(s.match, nameOf), nameOf), null);
  });

  test('screen-reader label', () => {
    assert.equal(
      momentLabel({ kind: 'six', kicker: 'BOUNDARY', headline: 'SIX', detail: 'Ravi · 7 (2)', freeHit: true, strip: 'FIFTY · RAVI' }),
      'SIX. Ravi · 7 (2). Free hit. FIFTY · RAVI',
    );
  });
});
