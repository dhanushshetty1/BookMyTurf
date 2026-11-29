# Cricket scoring engine

Lives in the mobile app at `src/features/match-scoring/engine/` (it was the root
`cricketRules/` folder). The app imports it only through `index.ts`; the screens and
storage around it are in the parent `match-scoring/` folder.

The Analycket cricket scoring engine as pure TypeScript, with no UI and no
dependencies. It covers balls, extras, wickets, free hits, hat-tricks, partnerships,
undo, innings and match end, and super overs. It also builds the data for the
**Score**, **Card**, **Overs** and **Feed** tabs. It works in any framework (React
Native, React, Vue, Node, …).

Ported from `analycket-mobile/src/logic` (copied 2026-11-25). The match data shape is
the same, so matches saved by the app load here as they are.

## Layout

```
engine/
  index.ts          public API (import everything from here)
  types.ts          Match, Innings, Ball, … data shapes
  engine.ts         the rules: processBall, processWicket, undo, innings/match end, player picks
  scorer.ts         createScorer(): stateful wrapper with an undo history
  innings.ts        partnerships, fall of wickets, scorecard rows
  dismissal.ts      dismissal modes, free-hit rules, "c Kiran b Ravi" text
  milestones.ts     50s / 100s and partnership milestones
  superOver.ts      super over creation and result
  format.ts         fmtOvers, economy, strike rate, result text
  views/
    score.ts        scoreView()  — Score tab
    card.ts         liveScorecard() / matchScorecard() — Card tab
    overs.ts        liveOvers() / matchOvers() — Overs tab
    feed.ts         liveFeed() / buildMatchCommentary() — Feed tab
    ballChip.ts     chip label + colour kind for a ball ("4", "Wd", "W1", "·")
  __tests__/engine.test.ts
```

## Quick start

```ts
import { createMatch, createScorer, scoreView, liveScorecard, liveOvers, liveFeed, needs } from './engine/index.ts';

const scorer = createScorer(
  createMatch({
    warriors: ['p1', 'p2', 'p3'],
    hustlers: ['p4', 'p5', 'p6'],
    battingTeam: 'Warriors',
    totalOvers: 5,
    maxOvBowler: 2,
  }),
  { onChange: match => save(match) },       // persist / sync each change
);

// Before each ball, pick whoever is missing (in this order).
const n = needs(scorer.match);              // { needStriker, needNonStriker, needBowler, ready }
scorer.selectBatter('striker', 'p1');
scorer.selectBatter('nonStriker', 'p2');
scorer.selectBowler('p4');

scorer.runs(4);
const nameOf = (pid: string) => players[pid].name;
const view = scoreView(scorer.match, nameOf);
```

### Scoring pad → scorer calls

| Button | Call |
|---|---|
| 0 1 2 3 4 5 6 | `scorer.runs(n)` |
| Wd+ | `scorer.wide(runs)` (runs run on top of the 1 wide) |
| Nb+ | `scorer.noBall(runs, 'bat' \| 'bye')` |
| B+ | `scorer.byes(runs)` |
| Cd+ | `scorer.droppedCatch(runs, fielderPid)` |
| OUT | `scorer.wicket({ mode, fielderPid, outPid, runs })` |
| OUT on a no-ball (run out) | `scorer.noBallRunOut({ nbRuns, runs, fielderPid, outPid })` |
| OUT on a wide (stumped / run out) | `scorer.wideWicket({ mode, runs, fielderPid, outPid })` |
| Swap strike | `scorer.swapStrike()` |
| Undo | `scorer.undo()` (also undoes batter and bowler picks) |
| End Match | `scorer.abandon()` (saved as abandoned, no result) |
| Start 2nd innings | `scorer.startSecondInnings()` (when `phase === 'innings_break'`) |

The OUT flow, as in the app:
- Offer `scoreView(match).dismissalModes`. There are fewer on a free hit.
- If `mode.needsFielder`, ask for the fielder (the wicketkeeper for stumped).
- For `run_out`, and for anything in `CHOOSE_OUT_BATTER` (retired, obstructed), ask
  which batter is out when two are in.
- For `run_out`, ask how many runs were completed (0–6).

Player pickers: `availableBatters(match, role)` and `eligibleBowlers(match)`. A bowler
is eligible if they're not over `maxOvBowler` and didn't bowl the last over.

`match.phase` is `'play'`, then `'innings_break'`, then `'done'`. A natural finish (target
reached, all out, overs done) ends the innings or match on its own, and `match.result`
is set.

## The four tabs

| Tab | Function | Gives you |
|---|---|---|
| Score | `scoreView(match, nameOf)` | score, overs, CRR, extras; `hero` (Partnership / Need, the CRR·Projected·Extras or CRR·RRR·Target strip); batters at the crease with SR and the LAST MAN flag; bowler O-R-W-Eco; `thisOver` chips and empty slots; free hit; hat-trick; `needs`; `canUndo` |
| Card | `liveScorecard(match, nameOf)` / `matchScorecard(match, nameOf)` | batting rows with dismissal text and `*`, yet to bat / did not bat, dropped catches, extras, total, partnerships (with each batter's share), fall of wickets, bowling (O R W Econ SR) |
| Overs | `liveOvers(match)` / `matchOvers(match)` | one row per over: chips, runs, wickets, score at the end of the over, `big` (10+), the live over first with empty slots; `runsPerOver` for a chart |
| Feed | `liveFeed(match, nameOf, { title })` | rows newest first: `ball` (title "SIX" / "WICKET" …, detail, FREE HIT / HAT-TRICK flags), `over` summaries, `milestone` (FIFTY, 50-run partnership), `event` (toss, break, result), plus innings headers |

Ball chips: `ballChip(ball)` returns `{ label, kind }`. `kind` is `dot`, `run`, `four`,
`six`, `wicket`, `wide`, `noball`, `bye` or `drop`. `CHIP_COLORS[kind]` has the app's
colours.

## Pure API (no wrapper)

Each function takes a match and returns a new one, and never changes its input:

```ts
let m = createMatch({ ... });
m = selectBatter(m, 'striker', 'p1');
m = selectBatter(m, 'nonStriker', 'p2');
m = selectBowler(m, 'p4');
m = processBall(m, { type: 'R', runs: 1 });
m = processBall(m, { type: 'NB', runs: 4, nbRuns: 'bat' });
m = processWicket(m, { mode: 'caught', fielderPid: 'p5' });
m = undoBall(m);                 // undo within the current over
m = undoInningsBreak(m);         // at the break: back to before the last ball
m = startSecondInnings(m);
```

The `createScorer` wrapper adds a whole-state undo history of up to 40 steps. That's
how the app's Undo works.

## Rules (same as the app)

- **Wide**: 1 + runs, all extras, charged to the bowler. No ball faced, and the over
  does not advance.
- **No-ball**: 1-run penalty (an extra, charged to the bowler). Runs off the bat go to
  the batter, or byes go to extras. Counts as a ball faced. The **next ball is a free
  hit**, and a wide keeps the free hit alive.
- **Byes**: a legal ball. Team runs and extras only.
- **Dropped catch**: a legal ball, recorded against the fielder.
- **Odd runs** change strike. **End of over** changes strike, except right after a
  wicket. When a wicket falls on the last ball, strike is settled once the new batter
  comes in.
- **Bowler's wickets**: bowled, caught, lbw, stumped and hit wicket. Run outs and the
  rest aren't credited to the bowler.
- **Retired / timed out**: a wicket but not a ball.
- **Free hit**: only run out, obstructing, handled, hit twice, retired and timed out.
- **Last man stands**: when everyone else is out, the last batter bats alone. The
  innings ends when they are out too (all out = the whole squad).
- **Hat-trick**: 3 of the bowler's own wickets in a row. Extras and the other end's
  overs don't break the run.
- **Milestones**: every 50 for a batter or a partnership, stored on the ball.
- **Super over**: `createSuperOver(tiedMatch)` gives 6 balls and 2 wickets per side.

## Differences from the app

- **Undo snapshots are compact.** In the app, each ball's undo snapshot also holds the
  snapshots of the earlier balls in the over, so its size doubles with every ball. An
  over with many wides gets very large (about 40 wides in one over ran out of memory).
  Here each snapshot leaves the others out, and `undoBall` restores them from the
  current over. Undo behaves exactly the same.
- **Last man before the first legal ball.** The app's `isLastManStanding` needed at
  least one legal ball. If all but one batter were out before that (e.g. timed out,
  then a run out on a no-ball), scoring got stuck asking for a non-striker who doesn't
  exist. Fixed here.
- `processWicket(match, { mode, fielderPid, outPid, runs })` takes an object instead
  of positional arguments.
- No Player of the Match or day awards (`awardScoring.js`), because the four tabs
  don't use them. `endMatch` sets `result` only.
- The feed's first line takes a `title` option (default `'Analycket'`).
- `applySuperOverToParent` keeps only the result merge, without the app's
  `superOverIds` / `regulationResult` bookkeeping.

Parity was checked against the app's original JS. 3,000 random games (115,441 steps:
runs, every extra, every dismissal mode, run outs off extras, undo, the innings break)
produced the same match state after every step. The Feed, Overs and partnership
output matched too.

## How the app uses it

- Imports keep their `.ts` extensions so the folder also runs on Node directly; the
  app's `tsconfig.json` enables `"allowImportingTsExtensions"` and Metro bundles them.
- Team names are fixed to `'Warriors'` / `'Hustlers'`. The app stores the names typed at
  setup and maps them in (`../teams.ts`), including in feed and result sentences.
- `CHIP_COLORS` holds Analycket's colours; the app uses the Floodlight palette in
  `../components/BallChip.tsx` instead.

## Tests

From `mobile/`:

```
npm test   # engine tests plus the app's scoring-flow tests (Node ≥ 22.18, runs .ts directly)
```
