import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  abandonMatch, availableBatters, createMatch, createScorer, eligibleBowlers, isFreeHit, liveFeed,
  liveOvers, liveScorecard, matchScorecard, needs, processBall, processWicket, scoreView, undoBall,
  type Match,
} from '../index.ts';

const nameOf = (pid: string) => pid.toUpperCase();

/** 3 v 3, 2 overs, Warriors bat; w0 on strike, w1 at the other end, h0 bowling. */
function ready(overrides: Partial<Parameters<typeof createMatch>[0]> = {}) {
  const s = createScorer(createMatch({
    warriors: ['w0', 'w1', 'w2'], hustlers: ['h0', 'h1', 'h2'], battingTeam: 'Warriors', totalOvers: 2, maxOvBowler: 1, ...overrides,
  }));
  s.selectBatter('striker', 'w0');
  s.selectBatter('nonStriker', 'w1');
  s.selectBowler('h0');
  return s;
}

const inn1 = (m: Match) => m.inn1;
const bat = (m: Match, pid: string) => m.inn1.batting.find(b => b.pid === pid)!;

describe('setup', () => {
  test('a new match needs striker, non-striker and bowler', () => {
    const m = createMatch({ warriors: ['a', 'b'], hustlers: ['c', 'd'], battingTeam: 'Hustlers' });
    assert.deepEqual(needs(m), { needStriker: true, needNonStriker: false, needBowler: true, ready: false });
    assert.equal(m.bowling1stTeam, 'Warriors');
    assert.deepEqual(availableBatters(m, 'striker'), ['c', 'd']);
  });

  test('common player is added to both sides', () => {
    const m = createMatch({ warriors: ['a'], hustlers: ['b'], commonPlayer: 'x', battingTeam: 'Warriors' });
    assert.deepEqual([m.warriors, m.hustlers], [['a', 'x'], ['b', 'x']]);
  });
});

describe('runs and extras', () => {
  test('odd runs change strike; boundaries counted', () => {
    const s = ready();
    s.runs(1);
    assert.equal(s.match.striker, 'w1');
    s.runs(4);
    s.runs(6);
    assert.deepEqual([bat(s.match, 'w1').runs, bat(s.match, 'w1').fours, bat(s.match, 'w1').sixes], [10, 1, 1]);
    assert.equal(inn1(s.match).runs, 11);
    assert.equal(inn1(s.match).balls, 3);
  });

  test('wide: 1 + runs, all extras, no ball faced, over does not advance', () => {
    const s = ready();
    s.wide(2);
    const m = s.match;
    assert.equal(m.inn1.runs, 3);
    assert.equal(m.inn1.extras.wd, 3);
    assert.equal(m.inn1.balls, 0);
    assert.equal(bat(m, 'w0').balls, 0);
    assert.equal(m.inn1.bowling[0].runs, 3);
  });

  test('no-ball off the bat vs byes', () => {
    const s = ready();
    s.noBall(4); // 4 off the bat
    assert.deepEqual([s.match.inn1.runs, s.match.inn1.extras.nb, bat(s.match, 'w0').runs, bat(s.match, 'w0').balls, s.match.inn1.bowling[0].runs], [5, 1, 4, 1, 5]);
    s.undo();
    s.noBall(2, 'bye'); // 2 byes
    assert.deepEqual([s.match.inn1.runs, s.match.inn1.extras.nb, bat(s.match, 'w0').runs, s.match.inn1.bowling[0].runs], [3, 3, 0, 1]);
  });

  test('byes are legal, not the batter\'s or bowler\'s', () => {
    const s = ready();
    s.byes(1);
    assert.deepEqual([s.match.inn1.runs, s.match.inn1.extras.b, s.match.inn1.balls, bat(s.match, 'w0').runs, s.match.inn1.bowling[0].runs], [1, 1, 1, 0, 0]);
    assert.equal(s.match.striker, 'w1');
  });

  test('free hit after a no-ball; a wide keeps it; only no-ball dismissals allowed', () => {
    const s = ready();
    s.noBall(0);
    assert.equal(isFreeHit(s.match), true);
    s.wide(0);
    assert.equal(isFreeHit(s.match), true);
    const before = s.match;
    s.wicket({ mode: 'bowled' });
    assert.equal(s.match, before, 'bowled is ignored on a free hit');
    assert.ok(scoreView(s.match, nameOf).dismissalModes.every(m => ['run_out', 'obstructed', 'handled', 'hit_twice', 'retired', 'timed_out'].includes(m.id)));
    s.runs(0);
    assert.equal(isFreeHit(s.match), false);
  });
});

describe('overs and wickets', () => {
  test('over end swaps strike and clears the bowler; same bowler cannot bowl again', () => {
    const s = ready();
    for (let i = 0; i < 6; i++) s.runs(0);
    assert.equal(s.match.striker, 'w1');
    assert.equal(s.match.currentBowler, null);
    assert.equal(s.match.lastBowler, 'h0');
    assert.deepEqual(eligibleBowlers(s.match), ['h1', 'h2']);
  });

  test('caught: bowler and catcher credited, new batter needed', () => {
    const s = ready();
    s.wicket({ mode: 'caught', fielderPid: 'h2' });
    const m = s.match;
    assert.equal(m.inn1.wickets, 1);
    assert.equal(m.inn1.bowling[0].wickets, 1);
    assert.deepEqual(m.inn1.catches, ['h2']);
    assert.equal(m.striker, null);
    assert.equal(needs(m).needStriker, true);
    assert.equal(liveScorecard(m, nameOf).batting[0].status, 'c H2 b H0');
  });

  test('run out of the non-striker with completed runs: runs to the striker', () => {
    const s = ready();
    s.wicket({ mode: 'run_out', fielderPid: 'h1', outPid: 'w1', runs: 1 });
    const m = s.match;
    assert.equal(bat(m, 'w0').runs, 1);
    assert.equal(bat(m, 'w1').out, true);
    assert.equal(m.inn1.bowling[0].wickets, 0, 'run out is not the bowler\'s');
    assert.equal(m.striker, 'w0');
  });

  test('hat-trick', () => {
    const s = createScorer(createMatch({ warriors: ['a', 'b', 'c', 'd', 'e'], hustlers: ['h'], battingTeam: 'Warriors', totalOvers: 2 }));
    s.selectBatter('striker', 'a'); s.selectBatter('nonStriker', 'b'); s.selectBowler('h');
    s.wicket({ mode: 'bowled' }); s.selectBatter('striker', 'c');
    s.wicket({ mode: 'lbw' });
    assert.equal(scoreView(s.match, nameOf).hatTrickBowler, 'h');
    s.selectBatter('striker', 'd');
    s.wicket({ mode: 'bowled' });
    assert.equal(s.match.inn1.ballLog.at(-1)!.hatTrick, true);
  });

  test('last man bats alone, then all out ends the innings', () => {
    const s = ready();
    s.wicket({ mode: 'bowled' }); s.selectBatter('striker', 'w2');
    s.wicket({ mode: 'bowled' });
    const v = scoreView(s.match, nameOf);
    assert.equal(v.lastManStanding, true);
    assert.deepEqual(v.batters.map(b => [b.pid, b.lastMan]), [['w1', true]]);
    assert.equal(needs(s.match).ready, true);
    s.wicket({ mode: 'bowled' });
    assert.equal(s.match.phase, 'innings_break');
  });
});

describe('innings and match end', () => {
  test('overs complete → break → chase → result', () => {
    const s = ready({ totalOvers: 1 });
    for (let i = 0; i < 6; i++) s.runs(i === 0 ? 4 : 0);
    assert.equal(s.match.phase, 'innings_break');
    assert.equal(s.match.battingTeam, 'Hustlers');
    s.startSecondInnings();
    s.selectBatter('striker', 'h0'); s.selectBatter('nonStriker', 'h1'); s.selectBowler('w0');
    assert.deepEqual(scoreView(s.match, nameOf).hero.strip, [['CRR', '0.00'], ['RRR', '5.00'], ['Target', '5']]);
    s.runs(6);
    assert.equal(s.match.phase, 'done');
    assert.deepEqual(s.match.result, { winner: 'Hustlers', margin: '3 wickets' });
  });

  test('undo at the innings break goes back to before the last ball', () => {
    const s = ready({ totalOvers: 1 });
    for (let i = 0; i < 6; i++) s.runs(0);
    s.undo();
    assert.equal(s.match.phase, 'play');
    assert.equal(s.match.inn1.balls, 5);
  });

  test('abandon', () => {
    const m = abandonMatch(ready().match);
    assert.deepEqual(m.result, { winner: null, margin: null, abandoned: true });
  });
});

describe('undo', () => {
  test('undoBall restores the previous ball, repeatedly, within an over', () => {
    let m = ready().match;
    const states = [m];
    for (const r of [1, 4, 0]) { m = processBall(m, { type: 'R', runs: r }); states.push(m); }
    m = processBall(m, { type: 'WD', runs: 0 }); states.push(m);
    for (let i = states.length - 2; i >= 0; i--) {
      m = undoBall(m);
      assert.deepEqual(stripSnaps(m), stripSnaps(states[i]));
    }
  });

  test('scorer undo also reverts player picks', () => {
    const s = ready();
    s.selectBowler('h1');
    s.undo();
    assert.equal(s.match.currentBowler, 'h0');
  });

  test('undo snapshots stay small with many extras in one over', () => {
    let m = ready().match;
    for (let i = 0; i < 40; i++) m = processBall(m, { type: 'WD', runs: 0 });
    assert.ok(JSON.stringify(m).length < 2_000_000, `match JSON is ${JSON.stringify(m).length} bytes`);
    for (let i = 0; i < 40; i++) m = undoBall(m);
    assert.equal(m.inn1.runs, 0);
  });
});

describe('views', () => {
  test('score tab — the screenshot: last man batting alone, 9 sixes', () => {
    const s = createScorer(createMatch({ warriors: ['r', 'a'], hustlers: ['ravi', 'b'], battingTeam: 'Warriors', totalOvers: 5, maxOvBowler: 5 }));
    s.selectBatter('striker', 'r'); s.selectBatter('nonStriker', 'a'); s.selectBowler('b');
    s.wicket({ mode: 'run_out', outPid: 'a', fielderPid: 'b' }); // r is now the last man, alone
    for (let i = 0; i < 5; i++) s.runs(6);                          // over ends
    s.selectBowler('ravi');
    for (let i = 0; i < 4; i++) s.runs(6);
    const v = scoreView(s.match, nameOf);
    assert.equal(v.score, '54/1');
    assert.equal(v.lastManStanding, true);
    assert.deepEqual(v.batters.map(b => [b.name, b.runs, b.balls, b.fours, b.sixes, b.sr, b.lastMan]), [['R', 54, 10, 0, 9, '540', true]]); // faced the run-out ball too
    assert.deepEqual(v.bowler, { pid: 'ravi', name: 'RAVI', overs: '0.4', runs: 24, wickets: 0, economy: '36.0' });
    assert.deepEqual([v.thisOver.balls.map(b => b.label), v.thisOver.emptySlots], [['6', '6', '6', '6'], 2]);
    assert.equal(v.overs, '1.4');
    assert.equal(v.crr, '32.40');
  });

  test('card, overs and feed', () => {
    const s = ready();
    s.runs(4); s.wide(0); s.runs(1);        // w1 now on strike
    s.wicket({ mode: 'caught', fielderPid: 'h1' });
    s.selectBatter('striker', 'w2');
    s.runs(0); s.runs(0); s.runs(0);        // over ends
    const m = s.match;

    const card = liveScorecard(m, nameOf);
    assert.deepEqual(card.batting.map(b => [b.name, b.runs, b.balls, b.status]), [
      ['W0', 5, 2, 'batting'], ['W1', 0, 1, 'c H1 b H0'], ['W2', 0, 3, 'batting'],
    ]);
    assert.equal(card.extras.total, 1);
    assert.equal(card.total.text, '6/1 (1.0 ov)');
    assert.deepEqual(card.bowling.map(b => [b.name, b.overs, b.runs, b.wickets, b.economy]), [['H0', '1.0', 6, 1, '6.0']]);
    assert.equal(card.fallOfWickets[0].over, '1.3');
    assert.equal(card.partnerships[0].label, 'W0 & W1');

    const overs = liveOvers(m);
    assert.equal(overs.rows.length, 1);
    assert.deepEqual(overs.rows[0].chips.map(c => c.label), ['4', 'Wd', '1', 'W', '·', '·', '·']);
    assert.equal(overs.rows[0].score, '6/1');

    const feed = liveFeed(m, nameOf);
    assert.equal(feed[0].line.kind, 'over'); // newest first: end of over 1
    assert.equal(feed[0].header, '1st innings');
    const titles = feed.filter(r => r.line.kind === 'ball').map(r => (r.line as { title: string }).title);
    assert.deepEqual(titles.reverse(), ['FOUR', 'Wide', '1 run', 'WICKET', 'Dot ball', 'Dot ball', 'Dot ball']);

    assert.equal(matchScorecard(m, nameOf).length, 1);
  });
});

function stripSnaps(m: Match) {
  return JSON.parse(JSON.stringify(m, (k, v) => (k === '_snap' ? undefined : v)));
}

void processWicket;
