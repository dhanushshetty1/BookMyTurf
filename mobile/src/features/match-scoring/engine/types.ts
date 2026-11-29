// Data shapes for the scoring engine. They match the match documents the Analycket
// app stores, so a saved match can be loaded straight into this engine.

export type TeamName = 'Warriors' | 'Hustlers';
export type PlayerId = string;

/**
 * Ball types:
 *   R  runs off the bat (0–6)          W  wicket
 *   WD wide (+ runs)                   NB no-ball (+ runs off the bat or byes)
 *   B  byes / leg byes off a legal ball
 *   CD dropped catch (+ runs) — a legal ball that records who dropped it
 */
export type BallType = 'R' | 'W' | 'WD' | 'NB' | 'B' | 'CD';

/** On a no-ball: runs hit by the batter ('bat') or byes / leg byes ('bye'). */
export type NbRuns = 'bat' | 'bye';

export type DismissalMode =
  | 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped' | 'hit_wicket'
  | 'handled' | 'obstructed' | 'hit_twice' | 'timed_out' | 'retired';

/**
 * play           scoring
 * innings_break  innings 1 ended, waiting for startSecondInnings()
 * done           finished (result set)
 * review         finished, held for review by the host app (kept for stored matches)
 */
export type Phase = 'play' | 'innings_break' | 'done' | 'review';

export interface BatterShare {
  pid: PlayerId;
  runs: number;
  balls: number;
}

export type Milestone =
  | { kind: 'batter'; pid: PlayerId; value: number; runs: number; balls: number; fours: number; sixes: number }
  | { kind: 'partnership'; pids: [PlayerId, PlayerId]; value: number; runs: number; balls: number; shares: [BatterShare, BatterShare] | null };

/** One delivery (or a wicket between deliveries: retired / timed out). */
export interface Ball {
  type: BallType;
  runs: number;
  /** Counts toward the over. */
  legal: boolean;
  /** Short text, e.g. "4", "Wd+1", "Nb+2b", "W (Caught)". */
  desc: string;
  nbRuns?: NbRuns;
  freeHit?: boolean;
  bowlerPid?: PlayerId;
  dropPid?: PlayerId;
  dismissal?: DismissalMode;
  dismissedPid?: PlayerId;
  fielderPid?: PlayerId;
  isDuck?: boolean;
  hatTrick?: boolean;
  milestones?: Milestone[];
  /** Match JSON before this ball. Only on `match.overBalls` (used by undoBall), never in ballLog. */
  _snap?: string;
}

export interface BattingLine {
  pid: PlayerId;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
  /** Set on scorecard rows for batters who have not come in. */
  yetToBat?: boolean;
}

export interface BowlingLine {
  pid: PlayerId;
  runs: number;
  wickets: number;
  /** Legal balls bowled. */
  balls: number;
}

export interface Extras {
  wd: number;
  nb: number;
  /** Byes / leg byes. */
  b?: number;
}

export interface Partnership {
  /** Sorted pair; batter2Pid is null for the last man batting alone. */
  batter1Pid: PlayerId;
  batter2Pid: PlayerId | null;
  runs: number;
  balls: number;
  extras: number;
  batter1Runs?: number;
  batter1Balls?: number;
  batter2Runs?: number;
  batter2Balls?: number;
}

export interface FallOfWicket {
  wicket: number;
  score: number;
  batterPid: PlayerId;
  over: number;
  ball: number;
}

export interface Innings {
  runs: number;
  wickets: number;
  /** Legal balls. */
  balls: number;
  /** In the order batters came in. */
  batting: BattingLine[];
  bowling: BowlingLine[];
  ballLog: Ball[];
  extras: Extras;
  catches?: PlayerId[];
  catchDrops?: PlayerId[];
  partnerships?: Partnership[];
  fallOfWickets?: FallOfWicket[];
}

/** Set when a wicket falls on the last ball of an over: who faces next waits for the new batter. */
export interface PendingOverStrike {
  previousStrikerId: PlayerId;
  previousNonStrikerId: PlayerId;
  dismissedPlayerId: PlayerId;
  endsCrossed: boolean;
}

export interface MatchResult {
  winner: TeamName | 'Tie' | null;
  margin: string | null;
  abandoned?: boolean;
}

export interface Match {
  id?: string;
  date?: string;
  matchNo?: number;

  /** Player ids in pick order. A common player may be in both. */
  warriors: PlayerId[];
  hustlers: PlayerId[];
  commonPlayer?: PlayerId | null;
  warriorsCaptain?: PlayerId | null;
  hustlersCaptain?: PlayerId | null;

  totalOvers: number;
  /** Max overs one bowler may bowl. */
  maxOvBowler: number;

  /** The side batting now. */
  battingTeam: TeamName;
  /** The side that bowled in innings 1 (it bats in innings 2). */
  bowling1stTeam: TeamName;
  tossWinner?: TeamName | null;
  tossChoice?: 'Bat' | 'Bowl' | null;

  /** 0 = first innings, 1 = second. */
  innings: 0 | 1;
  inn1: Innings;
  inn2: Innings;
  phase: Phase;

  striker: PlayerId | null;
  nonStriker: PlayerId | null;
  currentBowler: PlayerId | null;
  /** Bowler of the previous over (can't bowl two in a row). */
  lastBowler: PlayerId | null;
  /** Balls of the over in progress (with _snap for undo). */
  overBalls: Ball[];

  result: MatchResult | null;
  completedAt?: string;
  pendingOverStrike?: PendingOverStrike;
  /** Match JSON before the ball that ended innings 1 (undo at the innings break). */
  _inningsBreakUndoSnap?: string;

  // ── Super over only ──
  superOverMode?: boolean;
  sequence?: number;
  matchId?: string | null;
  status?: 'play' | 'complete' | 'tied';
  maxWickets?: number;
  battingFirst?: TeamName;
  battingSecond?: TeamName;
  createdAt?: string;
}

/** pid → display name. */
export type NameFn = (pid: PlayerId) => string;
