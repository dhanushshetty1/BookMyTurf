// A small stateful wrapper over the pure engine, with an undo history. This is how the
// app's score screen drives it: every action pushes the previous state, Undo pops it
// (so picking a bowler or batter can be undone too, not only balls).
import {
  abandonMatch, processBall, processNoBallRunOut, processWicket, processWideWicket, selectBatter, selectBowler,
  startSecondInnings, swapStrike, undoBall, undoInningsBreak,
  type BallInput, type WicketInput,
} from './engine.ts';
import { touchPartnershipFromMatch } from './innings.ts';
import type { DismissalMode, Match, NbRuns, PlayerId } from './types.ts';

export interface ScorerOptions {
  /** How many states Undo can step back through (default 40). */
  historyLimit?: number;
  /** Called after every change with the new match (save / sync it here). */
  onChange?: (match: Match) => void;
}

export interface Scorer {
  readonly match: Match;
  /** 0–6 runs off the bat. */
  runs(runs: number): Match;
  /** Wd+: wide + runs run (0 = plain wide). */
  wide(runs?: number): Match;
  /** Nb+: no-ball + runs off the bat (or byes with nbRuns: 'bye'). */
  noBall(runs?: number, nbRuns?: NbRuns): Match;
  /** B+: byes / leg byes. */
  byes(runs: number): Match;
  /** Cd+: dropped catch, with runs run and who dropped it. */
  droppedCatch(runs: number, dropPid: PlayerId | null): Match;
  /** OUT on a legal ball (or retired / timed out). */
  wicket(input: WicketInput): Match;
  /** Run out on a no-ball. */
  noBallRunOut(input: { nbRuns?: NbRuns; runs?: number; fielderPid?: PlayerId | null; outPid?: PlayerId | null }): Match;
  /** Stumped / run out on a wide. */
  wideWicket(input: { mode?: DismissalMode; runs?: number; fielderPid?: PlayerId | null; outPid?: PlayerId | null }): Match;
  /** Any ball input (see BallInput). */
  ball(input: BallInput): Match;
  selectBatter(role: 'striker' | 'nonStriker', pid: PlayerId): Match;
  selectBowler(pid: PlayerId): Match;
  swapStrike(): Match;
  startSecondInnings(): Match;
  /** End Match early: abandoned, no result. */
  abandon(): Match;
  undo(): Match;
  readonly canUndo: boolean;
  /** Replace the state (e.g. loaded from storage). Clears the history. */
  load(match: Match): Match;
}

export function createScorer(initial: Match, { historyLimit = 40, onChange }: ScorerOptions = {}): Scorer {
  let state = touchPartnershipFromMatch(initial);
  let history: string[] = [];

  const commit = (next: Match, pushUndo: boolean): Match => {
    if (next === state) return state; // nothing happened (e.g. a mode not allowed on a free hit)
    if (pushUndo) {
      history.push(JSON.stringify(state));
      if (history.length > historyLimit) history.shift();
    }
    state = touchPartnershipFromMatch(next);
    onChange?.(state);
    return state;
  };

  const act = (fn: (m: Match) => Match) => commit(fn(state), true);

  return {
    get match() { return state; },
    runs: runs => act(m => processBall(m, { type: 'R', runs })),
    wide: (runs = 0) => act(m => processBall(m, { type: 'WD', runs })),
    noBall: (runs = 0, nbRuns = 'bat') => act(m => processBall(m, { type: 'NB', runs, nbRuns })),
    byes: runs => act(m => processBall(m, { type: 'B', runs })),
    droppedCatch: (runs, dropPid) => act(m => processBall(m, { type: 'CD', runs, dropPid })),
    wicket: input => act(m => processWicket(m, input)),
    noBallRunOut: input => act(m => processNoBallRunOut(m, input)),
    wideWicket: input => act(m => processWideWicket(m, input)),
    ball: input => act(m => (input.type === 'W' ? processWicket(m, {}) : processBall(m, input))),
    selectBatter: (role, pid) => act(m => selectBatter(m, role, pid)),
    selectBowler: pid => act(m => selectBowler(m, pid)),
    swapStrike: () => act(swapStrike),
    startSecondInnings: () => commit(startSecondInnings(state), false),
    abandon: () => act(abandonMatch),
    undo: () => {
      let restored: Match;
      if (history.length) restored = JSON.parse(history.pop() as string) as Match;
      else if (state.phase === 'innings_break') restored = undoInningsBreak(state);
      else restored = undoBall(state);
      return commit(restored, false);
    },
    get canUndo() {
      return history.length > 0 || (state.overBalls?.length || 0) > 0 || !!state._inningsBreakUndoSnap;
    },
    load: match => {
      history = [];
      state = touchPartnershipFromMatch(match);
      onChange?.(state);
      return state;
    },
  };
}
