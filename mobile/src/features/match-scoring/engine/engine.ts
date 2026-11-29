// The scoring rules. Every function is pure: it takes a match and returns a new one
// (the input is never changed), so the host app can store, sync or diff states freely.
import {
  BOWLER_WICKET_MODES, DISMISSAL_MODES, FREE_HIT_DISMISSALS, NOT_A_BALL_DISMISSALS, WIDE_DISMISSALS,
  modeLabelOf, type DismissalModeInfo,
} from './dismissal.ts';
import { deepClone, otherTeam, teamIds } from './format.ts';
import {
  addToCurrentPartnership, ballTeamRuns, isWicketBall, recordFallOfWicket, syncPartnershipAtCrease,
  touchPartnershipFromMatch,
} from './innings.ts';
import { ballMilestones } from './milestones.ts';
import {
  SUPER_OVER_MAX_BALLS, SUPER_OVER_MAX_WICKETS, emptyBattingLine, emptyBowlingLine, emptyInnings,
  endSuperOverMatch, superOverNeedsNonStriker,
} from './superOver.ts';
import type {
  Ball, BallType, DismissalMode, Innings, Match, NbRuns, Partnership, PlayerId, TeamName,
} from './types.ts';

// ── Basics ───────────────────────────────────────────────────────────────────

export function currentInnings(match: Match): Innings {
  return match.innings === 0 ? match.inn1 : match.inn2;
}

function setCurrentInnings(match: Match, inn: Innings): Match {
  return match.innings === 0 ? { ...match, inn1: inn } : { ...match, inn2: inn };
}

export function battingTeamIds(match: Match): PlayerId[] {
  return teamIds(match, match.battingTeam);
}

export function bowlingTeamIds(match: Match): PlayerId[] {
  return teamIds(match, otherTeam(match.battingTeam));
}

function currentPartnership(inn: Innings): Partnership | null {
  const list = inn.partnerships || [];
  return list[list.length - 1] || null;
}

function outPidsOf(inn: Innings): Set<PlayerId> {
  return new Set((inn.batting || []).filter(b => b.out).map(b => b.pid));
}

/** Team that batted in innings 1 (during the break, match.innings is already 1). */
export function innings1BattingTeam(match: Match): TeamName {
  if (match.superOverMode && match.battingFirst) return match.battingFirst;
  return otherTeam(match.bowling1stTeam);
}

// ── Creating a match ─────────────────────────────────────────────────────────

export interface CreateMatchOptions {
  warriors: PlayerId[];
  hustlers: PlayerId[];
  /** Side batting first. */
  battingTeam: TeamName;
  totalOvers?: number;
  maxOvBowler?: number;
  tossWinner?: TeamName | null;
  tossChoice?: 'Bat' | 'Bowl' | null;
  commonPlayer?: PlayerId | null;
  warriorsCaptain?: PlayerId | null;
  hustlersCaptain?: PlayerId | null;
  matchNo?: number;
  date?: string;
}

/** A new match ready to score: no batters or bowler picked yet. */
export function createMatch(o: CreateMatchOptions): Match {
  const warriors = [...o.warriors];
  const hustlers = [...o.hustlers];
  // A common player plays for both sides.
  if (o.commonPlayer) {
    if (!warriors.includes(o.commonPlayer)) warriors.push(o.commonPlayer);
    if (!hustlers.includes(o.commonPlayer)) hustlers.push(o.commonPlayer);
  }
  return {
    date: o.date ?? new Date().toISOString(),
    matchNo: o.matchNo ?? 1,
    warriors, hustlers,
    commonPlayer: o.commonPlayer ?? null,
    warriorsCaptain: o.warriorsCaptain ?? warriors[0] ?? null,
    hustlersCaptain: o.hustlersCaptain ?? hustlers[0] ?? null,
    totalOvers: o.totalOvers ?? 10,
    maxOvBowler: o.maxOvBowler ?? 2,
    battingTeam: o.battingTeam,
    bowling1stTeam: otherTeam(o.battingTeam),
    tossWinner: o.tossWinner ?? null,
    tossChoice: o.tossChoice ?? null,
    innings: 0,
    inn1: emptyInnings(),
    inn2: emptyInnings(),
    phase: 'play',
    striker: null, nonStriker: null, currentBowler: null, lastBowler: null,
    overBalls: [],
    result: null,
  };
}

// ── State questions ──────────────────────────────────────────────────────────

/**
 * The last batter left is batting alone (on strike, no partner).
 * (The app also required a legal ball bowled, which left scoring stuck asking for a
 * non-striker when wickets fell before the first legal ball — e.g. timed out + a run
 * out on a no-ball. "Only one batter left" already rules out the start of an innings.)
 */
export function isLastManStanding(match: Match): boolean {
  const inn = currentInnings(match);
  if (!inn) return false;
  const outPids = outPidsOf(inn);
  if (battingTeamIds(match).filter(pid => !outPids.has(pid)).length !== 1) return false;
  return match.striker !== null && match.nonStriker === null;
}

/** Every batter is out (the innings must end). */
export function isAllOut(match: Match): boolean {
  const outPids = outPidsOf(currentInnings(match));
  return battingTeamIds(match).filter(pid => !outPids.has(pid)).length === 0;
}

/** False for log entries that are not a delivery (retired out / timed out). */
function isDelivery(ball: Ball): boolean {
  return !(ball.type === 'W' && ball.dismissal && NOT_A_BALL_DISMISSALS.has(ball.dismissal));
}

/**
 * The next delivery is a free hit: the last non-wide delivery was a no-ball.
 * A wide keeps the free hit alive. Derived from the log, so undo stays correct.
 */
export function isFreeHit(match: Match): boolean {
  const log = currentInnings(match)?.ballLog || [];
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].type === 'WD' || !isDelivery(log[i])) continue;
    return log[i].type === 'NB';
  }
  return false;
}

/** Dismissal modes the OUT sheet should offer for the next delivery. */
export function dismissalModesFor(match: Match): DismissalModeInfo[] {
  return isFreeHit(match)
    ? DISMISSAL_MODES.filter(m => FREE_HIT_DISMISSALS.has(m.id))
    : [...DISMISSAL_MODES];
}

/** Max dismissals in an innings: the whole squad (the last man bats alone). */
export function maxWicketsForTeam(teamSize: number): number {
  return Math.max(0, teamSize);
}

export function wicketsRemaining(match: Match): number {
  const inn = currentInnings(match);
  if (match.superOverMode) return Math.max(0, SUPER_OVER_MAX_WICKETS - (inn?.wickets || 0));
  return Math.max(0, maxWicketsForTeam(battingTeamIds(match).length) - (inn?.wickets || 0));
}

/** Who the scorer must pick before the next ball. Check in this order: striker, non-striker, bowler. */
export function needs(match: Match): { needStriker: boolean; needNonStriker: boolean; needBowler: boolean; ready: boolean } {
  const needStriker = !match.striker;
  const needNonStriker = match.superOverMode
    ? superOverNeedsNonStriker(match)
    : !!(match.striker && match.nonStriker === null && !isLastManStanding(match));
  const needBowler = !match.currentBowler;
  return { needStriker, needNonStriker, needBowler, ready: match.phase === 'play' && !needStriker && !needNonStriker && !needBowler };
}

/** Run rate so far, "24.92". */
export function getCRR(inn: Innings | null | undefined): string {
  if (!inn || inn.balls === 0) return '0.00';
  return (inn.runs / (inn.balls / 6)).toFixed(2);
}

/** Required run rate, "∞" when no balls are left. */
export function getRRR(inn: Innings, target: number, totalOvers: number): string {
  const ballsLeft = totalOvers * 6 - inn.balls;
  if (ballsLeft <= 0) return '∞';
  const need = target - inn.runs;
  if (need <= 0) return '0.00';
  return ((need / ballsLeft) * 6).toFixed(2);
}

/** Batted and still not out (did-not-bat excluded). Pass the crease to count batters yet to face. */
export function isNotOutBatsman(
  b: { pid: PlayerId; out: boolean; balls?: number; runs?: number; fours?: number; sixes?: number },
  { striker = null, nonStriker = null }: { striker?: PlayerId | null; nonStriker?: PlayerId | null } = {},
): boolean {
  if (b.out) return false;
  const faced = (b.balls || 0) > 0 || (b.runs || 0) > 0 || (b.fours || 0) > 0 || (b.sixes || 0) > 0;
  if (faced) return true;
  return b.pid === striker || b.pid === nonStriker;
}

// ── Hat-tricks ───────────────────────────────────────────────────────────────

function isBowlerWicket(b: Ball, bowlerPid: PlayerId): boolean {
  return b.type === 'W' && b.bowlerPid === bowlerPid && !!b.dismissal && BOWLER_WICKET_MODES.has(b.dismissal);
}

/**
 * The bowler's own legal deliveries, in order. Wides, no-balls, retired / timed out and
 * the other bowler's overs never break a hat-trick. Wickets not credited to the bowler
 * carry no bowlerPid, so each ball takes its over's bowler.
 */
function legalDeliveriesBy(ballLog: Ball[], bowlerPid: PlayerId): Ball[] {
  const mine: Ball[] = [];
  let over: Ball[] = [];
  const flush = () => {
    const overBowler = over.find(b => b.bowlerPid)?.bowlerPid;
    for (const b of over) {
      if (b.legal && isDelivery(b) && (b.bowlerPid || overBowler) === bowlerPid) mine.push(b);
    }
    over = [];
  };
  let legalInOver = 0;
  for (const b of ballLog) {
    over.push(b);
    if (b.legal && ++legalInOver === 6) { flush(); legalInOver = 0; }
  }
  flush();
  return mine;
}

/** The bowler's current run of wickets in a row (2 = on a hat-trick). */
export function bowlerWicketStreak(ballLog: Ball[], bowlerPid: PlayerId | null): Ball[] {
  if (!ballLog?.length || !bowlerPid) return [];
  const deliveries = legalDeliveriesBy(ballLog, bowlerPid);
  let i = deliveries.length;
  while (i > 0 && isBowlerWicket(deliveries[i - 1], bowlerPid)) i -= 1;
  return deliveries.slice(i);
}

/** The current bowler when on a hat-trick, else null. */
export function hatTrickBowler(match: Match): PlayerId | null {
  const pid = match?.currentBowler;
  const inn = match ? currentInnings(match) : null;
  if (!pid || !inn) return null;
  return bowlerWicketStreak(inn.ballLog, pid).length === 2 ? pid : null;
}

/** The latest ball completes a hat-trick (3rd wicket in a row, not the 4th+). */
export function isHatTrickBall(ballLog: Ball[], bowlerPid: PlayerId | null | undefined): boolean {
  if (!bowlerPid || !ballLog?.length) return false;
  if (!isBowlerWicket(ballLog[ballLog.length - 1], bowlerPid)) return false;
  const deliveries = legalDeliveriesBy(ballLog, bowlerPid);
  if (deliveries.length < 3) return false;
  if (!deliveries.slice(-3).every(b => isBowlerWicket(b, bowlerPid))) return false;
  const prior = deliveries[deliveries.length - 4];
  return !prior || !isBowlerWicket(prior, bowlerPid);
}

export function countHatTricksInLog(ballLog: Ball[], bowlerPid: PlayerId): number {
  if (!ballLog || !bowlerPid) return 0;
  let streak = 0;
  let count = 0;
  for (const b of legalDeliveriesBy(ballLog, bowlerPid)) {
    streak = isBowlerWicket(b, bowlerPid) ? streak + 1 : 0;
    if (streak === 3) count += 1;
  }
  return count;
}

// ── Scoring a ball ───────────────────────────────────────────────────────────

export interface BallInput {
  /** R runs · WD wide · NB no-ball · B byes · CD dropped catch. Use processWicket for 'W'. */
  type: Exclude<BallType, 'W'> | 'W';
  /** Runs off the bat / run (not counting the 1-run wide or no-ball penalty). */
  runs?: number;
  /** No-ball only: runs off the bat (default) or byes. */
  nbRuns?: NbRuns;
  /** Dropped catch only: the fielder who dropped it. */
  dropPid?: PlayerId | null;
}

function buildDesc(type: BallType, runs: number, nbByes = false): string {
  if (type === 'W') return runs > 0 ? `${runs}W` : 'W';
  if (type === 'WD') return runs > 0 ? `Wd+${runs}` : 'Wd';
  if (type === 'NB') return runs > 0 ? `Nb+${runs}${nbByes ? 'b' : ''}` : 'Nb';
  if (type === 'CD') return runs > 0 ? `Cd+${runs}` : 'Cd';
  if (type === 'B') return `${runs}b`;
  return String(runs);
}

/**
 * Score one delivery that is not a wicket: runs (0–6), wide, no-ball, byes or a dropped
 * catch. Handles extras, strike rotation, over end, innings end and match end.
 */
export function processBall(match: Match, ballInput: BallInput): Match {
  const snap = ballSnapshot(match);
  let m = deepClone(match);
  const inn = currentInnings(m);

  const { type, runs = 0, dropPid = null } = ballInput;
  // B = byes / leg byes off a legal ball: team runs and extras, not the batter's or the bowler's.
  const legal = type === 'R' || type === 'W' || type === 'CD' || type === 'B';
  const nbByes = type === 'NB' && ballInput.nbRuns === 'bye';
  let totalRuns = runs;
  let bowlerRuns = runs;

  syncPartnershipAtCrease(inn, m.striker, m.nonStriker, m);
  const strikerLine = inn.batting.find(b => b.pid === m.striker) || null;
  const batterBefore = strikerLine?.runs || 0;
  const standBefore = currentPartnership(inn)?.runs || 0;

  const ball: Ball = { type, runs, legal, desc: buildDesc(type, runs, nbByes), _snap: snap };
  if (type === 'NB') ball.nbRuns = nbByes ? 'bye' : 'bat';
  if (isFreeHit(m)) ball.freeHit = true;
  if (m.currentBowler) ball.bowlerPid = m.currentBowler;
  let partnershipExtras = 0;

  if (type === 'WD') {
    inn.extras.wd += 1 + runs;
    bowlerRuns = 1 + runs;
    totalRuns = 1 + runs;
  } else if (type === 'NB') {
    // The penalty run is an extra charged to the bowler. Runs off the bat go to the
    // batter (and bowler); byes go to extras only.
    inn.extras.nb += nbByes ? 1 + runs : 1;
    bowlerRuns = nbByes ? 1 : 1 + runs;
    totalRuns = 1 + runs;
  } else if (type === 'B') {
    inn.extras.b = (inn.extras.b || 0) + runs;
    bowlerRuns = 0;
  } else if (type === 'CD' && dropPid) {
    ball.dropPid = dropPid;
    inn.catchDrops = [...(inn.catchDrops || []), dropPid];
  }

  // Wide runs are never the batter's; no-ball byes and byes are extras. A no-ball counts
  // as a ball faced; a wide does not.
  const strikerScores = type !== 'W' && type !== 'WD';
  const batRuns = strikerScores && !nbByes && type !== 'B' ? runs : 0;
  const faced = strikerScores && (legal || type === 'NB') ? 1 : 0;

  inn.runs += totalRuns;
  if (type === 'WD' || type === 'B') partnershipExtras = totalRuns;
  else if (type === 'NB') partnershipExtras = nbByes ? totalRuns : 1;
  addToCurrentPartnership(inn, totalRuns, legal, partnershipExtras, { pid: m.striker, runs: batRuns, balls: faced });

  const bowler = inn.bowling.find(b => b.pid === m.currentBowler);
  if (bowler) {
    bowler.runs += bowlerRuns;
    bowler.balls += legal ? 1 : 0;
  }

  if (strikerScores) {
    const striker = inn.batting.find(b => b.pid === m.striker);
    if (striker) {
      striker.runs += batRuns;
      striker.balls += faced;
      if (batRuns === 4) striker.fours += 1;
      if (batRuns === 6) striker.sixes += 1;
    }
  }

  const milestones = ballMilestones({
    batter: strikerScores ? strikerLine : null, batterBefore, stand: currentPartnership(inn), standBefore, inn,
  });
  if (milestones.length) ball.milestones = milestones;

  // Odd runs change ends — only when both batters are in.
  if (m.nonStriker !== null && runs % 2 === 1 && !(legal && type === 'W')) {
    [m.striker, m.nonStriker] = [m.nonStriker, m.striker];
  }
  if (legal) inn.balls += 1;
  m.overBalls = [...m.overBalls, ball]; // keeps _snap for undo

  const { _snap: _s, ...ballForLog } = ball;
  inn.ballLog = [...inn.ballLog, ballForLog];
  m = setCurrentInnings(m, inn);

  if (legal && m.overBalls.filter(b => b.legal).length >= 6) m = endOver(m);
  return settleInningsEnd(m, match);
}

/**
 * Take the dismissed batter off the crease; when nobody else can come in, the survivor
 * goes on strike alone (last man / super over).
 */
function removeDismissedFromCrease(m: Match, outPid: PlayerId): Match {
  if (outPid === m.striker) m.striker = null;
  else if (outPid === m.nonStriker) m.nonStriker = null;

  if (!m.superOverMode && m.striker === null) {
    const curInn = currentInnings(m);
    const taken = new Set([...outPidsOf(curInn), m.nonStriker].filter(Boolean) as PlayerId[]);
    const canComeIn = battingTeamIds(m).filter(pid => !taken.has(pid));
    if (canComeIn.length === 0 && m.nonStriker !== null) {
      m.striker = m.nonStriker;
      m.nonStriker = null;
    }
  } else if (m.superOverMode && m.striker === null && m.nonStriker !== null) {
    m.striker = m.nonStriker;
    m.nonStriker = null;
  }

  syncPartnershipAtCrease(currentInnings(m), m.striker, m.nonStriker, m);
  return m;
}

/**
 * End the innings / match / super over when it is over.
 * @param before the match before this ball (kept for undo at the innings break)
 */
function settleInningsEnd(m: Match, before: Match): Match {
  if (!checkInningsEnd(m)) return m;
  if (m.innings === 0) return endInnings(m, JSON.stringify(before));
  return m.superOverMode ? endSuperOverMatch(m) : endMatch(m);
}

/**
 * Undo snapshot stored on a ball: the match before it, without the other balls'
 * snapshots (undoBall puts those back from the current over). Keeping them nested
 * would double the snapshot with every ball in the over.
 */
function ballSnapshot(match: Match): string {
  return JSON.stringify({ ...match, overBalls: (match.overBalls || []).map(({ _snap: _s, ...b }) => b) });
}

export interface WicketInput {
  mode?: DismissalMode;
  /** Catcher, run-out fielder or wicketkeeper. */
  fielderPid?: PlayerId | null;
  /** Who is out (defaults to the striker). Needed for run out / retired / obstructed. */
  outPid?: PlayerId | null;
  /** Run out only: runs completed before the run out (0–6). */
  runs?: number;
}

/**
 * A wicket on a legal delivery (or retired / timed out between deliveries).
 * On a free hit, modes a no-ball would not allow are ignored (match returned unchanged).
 */
export function processWicket(match: Match, { mode = 'bowled', fielderPid = null, outPid = null, runs = 0 }: WicketInput = {}): Match {
  if (isFreeHit(match) && !FREE_HIT_DISMISSALS.has(mode)) return match;

  const snap = ballSnapshot(match);
  let m = deepClone(match);
  const inn = currentInnings(m);

  const previousStrikerId = m.striker;
  const previousNonStrikerId = m.nonStriker;
  const isLastLegalBallOfOver = m.overBalls.filter(b => b.legal).length === 5;

  const dismissed = (outPid || m.striker) as PlayerId;
  const completedRuns = mode === 'run_out' ? Math.max(0, Math.min(6, Number(runs) || 0)) : 0;
  const modeLabel = modeLabelOf(mode);
  const bowlerWicket = BOWLER_WICKET_MODES.has(mode);
  const legal = !NOT_A_BALL_DISMISSALS.has(mode);
  const faced = legal ? 1 : 0;

  syncPartnershipAtCrease(inn, m.striker, m.nonStriker, m);
  const strikerLine = inn.batting.find(b => b.pid === previousStrikerId) || null;
  const batterBefore = strikerLine?.runs || 0;
  const standBefore = currentPartnership(inn)?.runs || 0;

  const ball: Ball = {
    type: 'W',
    runs: completedRuns,
    legal,
    desc: completedRuns > 0 ? `${completedRuns}W (${modeLabel})` : `W (${modeLabel})`,
    dismissal: mode,
    dismissedPid: dismissed,
    _snap: snap,
  };
  if (legal && isFreeHit(m)) ball.freeHit = true;
  if (bowlerWicket && m.currentBowler) ball.bowlerPid = m.currentBowler;
  if (fielderPid) ball.fielderPid = fielderPid;

  const outLine = inn.batting.find(b => b.pid === dismissed);
  const strikerRunOut = mode === 'run_out' && dismissed === previousStrikerId;
  // Odd completed runs before the striker is run out: the batters have changed ends.
  const endsCrossed = strikerRunOut && m.nonStriker !== null && completedRuns % 2 === 1;

  // Completed runs always belong to the striker (even when the non-striker is run out).
  if (completedRuns > 0) {
    inn.runs += completedRuns;
    if (strikerLine) {
      strikerLine.runs += completedRuns;
      if (completedRuns === 4) strikerLine.fours += 1;
      if (completedRuns === 6) strikerLine.sixes += 1;
    }
    if (endsCrossed) [m.striker, m.nonStriker] = [m.nonStriker, m.striker];
  }

  if (outLine && (outLine.runs || 0) === 0) ball.isDuck = true;

  inn.wickets += 1;
  inn.balls += faced;
  addToCurrentPartnership(inn, ballTeamRuns(ball), legal, 0, { pid: previousStrikerId, runs: completedRuns, balls: faced });
  recordFallOfWicket(inn, dismissed);
  if (outLine) outLine.out = true;

  // The striker faced the delivery (before any run-out strike swap).
  if (legal && strikerLine) strikerLine.balls += 1;

  // Only a catch is a catch — run-out / stumping fielders are on the ball (fielderPid).
  if (fielderPid && mode === 'caught') inn.catches = [...(inn.catches || []), fielderPid];

  const bowler = inn.bowling.find(b => b.pid === m.currentBowler);
  if (bowler) {
    if (bowlerWicket) bowler.wickets += 1;
    bowler.balls += faced;
    if (completedRuns > 0) bowler.runs += completedRuns;
  }

  if (ball.bowlerPid && isHatTrickBall([...inn.ballLog, ball], ball.bowlerPid)) ball.hatTrick = true;

  const milestones = ballMilestones({ batter: strikerLine, batterBefore, stand: currentPartnership(inn), standBefore, inn });
  if (milestones.length) ball.milestones = milestones;

  m.overBalls = [...m.overBalls, ball];
  const { _snap: _ws, ...wicketForLog } = ball;
  inn.ballLog = [...inn.ballLog, wicketForLog];
  m = setCurrentInnings(m, inn);
  m = removeDismissedFromCrease(m, dismissed);

  const overEnds = m.overBalls.filter(b => b.legal).length >= 6;
  if (
    isLastLegalBallOfOver && overEnds && previousStrikerId && previousNonStrikerId
    && (m.striker === null || m.nonStriker === null) && !isLastManStanding(m)
  ) {
    m.pendingOverStrike = { previousStrikerId, previousNonStrikerId, dismissedPlayerId: dismissed, endsCrossed };
  }

  if (overEnds) m = endOver(m);
  return settleInningsEnd(m, match);
}

/**
 * Run out on a no-ball: scored like Nb+ (penalty, runs, free hit next), then the batter
 * is run out on that same ball. Not a legal ball; the bowler gets no wicket.
 */
export function processNoBallRunOut(
  match: Match,
  { nbRuns = 'bat', runs = 0, fielderPid = null, outPid = null }: { nbRuns?: NbRuns; runs?: number; fielderPid?: PlayerId | null; outPid?: PlayerId | null } = {},
): Match {
  return processExtraWicket(match, { type: 'NB', runs, nbRuns }, { mode: 'run_out', fielderPid, outPid });
}

/**
 * Stumped or run out off a wide: scored like Wd+ (no ball faced, over does not advance),
 * then the batter is out. A stumping is the bowler's wicket, always the striker, no runs.
 */
export function processWideWicket(
  match: Match,
  { mode = 'run_out', runs = 0, fielderPid = null, outPid = null }: { mode?: DismissalMode; runs?: number; fielderPid?: PlayerId | null; outPid?: PlayerId | null } = {},
): Match {
  if (!WIDE_DISMISSALS.includes(mode)) return match;
  if (isFreeHit(match) && !FREE_HIT_DISMISSALS.has(mode)) return match;
  const stumped = mode === 'stumped';
  return processExtraWicket(
    match,
    { type: 'WD', runs: stumped ? 0 : runs },
    { mode, fielderPid, outPid: stumped ? null : outPid },
  );
}

/** A wide / no-ball on which a batter is also out. */
function processExtraWicket(
  match: Match, ballInput: BallInput,
  { mode, fielderPid = null, outPid = null }: { mode: DismissalMode; fielderPid?: PlayerId | null; outPid?: PlayerId | null },
): Match {
  const completedRuns = Math.max(0, Math.min(6, Number(ballInput.runs) || 0));
  const strikerBefore = match.striker;
  const dismissed = (outPid || strikerBefore) as PlayerId;
  let m = processBall(match, { ...ballInput, runs: completedRuns });

  // Winning runs already ended the match / innings — nobody left to dismiss.
  if (m.innings !== match.innings || m.phase !== match.phase) return m;

  // Same strike rule as a legal run out: ends change on odd runs only when the
  // striker is the one run out (processBall swapped unconditionally).
  if (completedRuns % 2 === 1 && dismissed !== strikerBefore && m.striker && m.nonStriker) {
    [m.striker, m.nonStriker] = [m.nonStriker, m.striker];
  }

  const inn = currentInnings(m);
  const wicket: Partial<Ball> = { dismissal: mode, dismissedPid: dismissed, ...(fielderPid ? { fielderPid } : {}) };
  const outLine = inn.batting.find(b => b.pid === dismissed);
  if (outLine && !(outLine.runs || 0)) wicket.isDuck = true;

  // Tag the extra just recorded (the overBalls copy keeps _snap for undo).
  const overBall = m.overBalls[m.overBalls.length - 1];
  const logBall = inn.ballLog[inn.ballLog.length - 1];
  const desc = `${logBall.desc} W (${modeLabelOf(mode)})`;
  if (overBall) Object.assign(overBall, wicket, { desc });
  Object.assign(logBall, wicket, { desc });

  inn.wickets += 1;
  recordFallOfWicket(inn, dismissed);
  if (outLine) outLine.out = true;
  if (BOWLER_WICKET_MODES.has(mode)) {
    const bowler = inn.bowling.find(b => b.pid === logBall.bowlerPid);
    if (bowler) bowler.wickets += 1;
  }

  m = setCurrentInnings(m, inn);
  m = removeDismissedFromCrease(m, dismissed);
  return settleInningsEnd(m, match);
}

// ── Overs, innings and match end ─────────────────────────────────────────────

export function endOver(match: Match): Match {
  const m = { ...match };
  // Change ends only when both batters are in — not after a wicket.
  if (m.striker !== null && m.nonStriker !== null) [m.striker, m.nonStriker] = [m.nonStriker, m.striker];
  m.overBalls = [];
  m.lastBowler = m.currentBowler;
  m.currentBowler = null;
  return m;
}

/**
 * After a wicket on the last ball of an over, who faces the next over is settled once
 * the new batter is picked:
 *   non-striker out                      → the new batter
 *   striker out, ends not crossed        → the surviving batter
 *   striker run out after 1 / 3 / 5 runs → the new batter
 */
export function applyPendingOverStrike(match: Match, newBatterId: PlayerId): Match {
  const pending = match?.pendingOverStrike;
  if (!pending || !newBatterId) return match;
  const { previousStrikerId, previousNonStrikerId, dismissedPlayerId, endsCrossed } = pending;
  const nonStrikerOut = dismissedPlayerId === previousNonStrikerId;
  const survivorId = nonStrikerOut ? previousStrikerId : previousNonStrikerId;
  const m = { ...match };
  if (nonStrikerOut || endsCrossed) {
    m.striker = newBatterId;
    m.nonStriker = survivorId;
  } else {
    m.striker = survivorId;
    m.nonStriker = newBatterId;
  }
  delete m.pendingOverStrike;
  return m;
}

export function checkInningsEnd(match: Match): boolean {
  const inn = currentInnings(match);
  if (match.superOverMode) {
    if (inn.wickets >= SUPER_OVER_MAX_WICKETS) return true;
    if (inn.balls >= SUPER_OVER_MAX_BALLS) return true;
    if (match.innings === 1 && inn.runs > (match.inn1?.runs || 0)) return true;
    return false;
  }
  if (isAllOut(match)) return true;                         // every batter out (last man included)
  if (inn.balls >= match.totalOvers * 6) return true;       // overs complete
  if (match.innings === 1 && inn.runs >= match.inn1.runs + 1) return true; // target reached
  return false;
}

/**
 * Move to the innings break.
 * @param undoSnap the match before the ball that ended the innings (for undo at the break)
 */
export function endInnings(match: Match, undoSnap: string | null = null): Match {
  const m = deepClone(match);
  const snap = undoSnap || m.overBalls?.[m.overBalls.length - 1]?._snap;
  if (snap) m._inningsBreakUndoSnap = snap;
  m.innings = 1;
  m.battingTeam = otherTeam(m.battingTeam);
  m.overBalls = [];
  m.currentBowler = null;
  m.lastBowler = null;
  m.striker = null;
  m.nonStriker = null;
  m.phase = 'innings_break';
  return m;
}

/** Start innings 2 after the break. */
export function startSecondInnings(match: Match): Match {
  if (match.phase !== 'innings_break') return match;
  const { _inningsBreakUndoSnap: _u, ...next } = match;
  return { ...next, phase: 'play' };
}

/** Finish the match and work out the result. */
export function endMatch(match: Match): Match {
  const m = deepClone(match);
  m.phase = 'done';
  const inn1Runs = m.inn1.runs;
  const inn2Runs = m.inn2.runs;
  const inn2Team = m.battingTeam;
  const inn1Team = otherTeam(inn2Team);

  if (inn2Runs > inn1Runs) {
    const wicketsLeft = teamIds(m, inn2Team).length - m.inn2.wickets;
    m.result = { winner: inn2Team, margin: `${wicketsLeft} wicket${wicketsLeft !== 1 ? 's' : ''}` };
  } else if (inn1Runs > inn2Runs) {
    const diff = inn1Runs - inn2Runs;
    m.result = { winner: inn1Team, margin: `${diff} run${diff !== 1 ? 's' : ''}` };
  } else {
    m.result = { winner: 'Tie', margin: 'match tied' };
  }
  m.completedAt = m.completedAt || new Date().toISOString();
  return m;
}

/** "End Match" before it finished: saved as abandoned, no winner. */
export function abandonMatch(match: Match): Match {
  const m = deepClone(match);
  m.phase = 'done';
  m.result = { winner: null, margin: null, abandoned: true };
  m.completedAt = m.completedAt || new Date().toISOString();
  return m;
}

// ── Undo ─────────────────────────────────────────────────────────────────────

/** Undo the last ball of the over in progress (from its snapshot). Unchanged if none. */
export function undoBall(match: Match): Match {
  const overBalls = match.overBalls || [];
  const last = overBalls[overBalls.length - 1];
  if (!last?._snap) return match;
  const before = JSON.parse(last._snap) as Match;
  // The earlier balls of this over, with their own snapshots, so undo can keep going.
  before.overBalls = deepClone(overBalls.slice(0, -1));
  return before;
}

export function canUndoInningsBreak(match: Match): boolean {
  return (match?.inn1?.ballLog?.length || 0) > 0;
}

/** At the innings break: back to before the ball that ended innings 1. */
export function undoInningsBreak(match: Match): Match {
  if (match?._inningsBreakUndoSnap) {
    try {
      return JSON.parse(match._inningsBreakUndoSnap) as Match;
    } catch {
      return match;
    }
  }
  return undoBall(match);
}

// ── Picking players ──────────────────────────────────────────────────────────

/** Batters who can be picked for a crease role (not out, not already at the other end). */
export function availableBatters(match: Match, role: 'striker' | 'nonStriker'): PlayerId[] {
  const inn = currentInnings(match);
  const out = outPidsOf(inn);
  const other = role === 'striker' ? match.nonStriker : match.striker;
  return battingTeamIds(match).filter(pid => !out.has(pid) && pid !== other);
}

/** Put a batter in as striker or non-striker. */
export function selectBatter(match: Match, role: 'striker' | 'nonStriker', pid: PlayerId): Match {
  let m = deepClone(match);
  const inn = currentInnings(m);
  if (!inn.batting.some(b => b.pid === pid)) inn.batting.push(emptyBattingLine(pid));
  if (role === 'striker') m.striker = pid; else m.nonStriker = pid;
  if (m.pendingOverStrike) m = applyPendingOverStrike(m, pid);
  return touchPartnershipFromMatch(m);
}

/**
 * Bowlers who may bowl the next over: not over their limit and not the last over's
 * bowler. Falls back to the whole side when nobody qualifies.
 */
export function eligibleBowlers(match: Match): PlayerId[] {
  const ids = bowlingTeamIds(match);
  const inn = currentInnings(match);
  const eligible = ids.filter(pid => {
    const bowl = inn.bowling.find(b => b.pid === pid);
    if (bowl && Math.floor(bowl.balls / 6) >= match.maxOvBowler) return false;
    return pid !== match.lastBowler;
  });
  return eligible.length ? eligible : [...ids];
}

/** Set the bowler for the over. */
export function selectBowler(match: Match, pid: PlayerId): Match {
  const m = deepClone(match);
  const inn = currentInnings(m);
  if (!inn.bowling.some(b => b.pid === pid)) inn.bowling.push(emptyBowlingLine(pid));
  m.currentBowler = pid;
  return m;
}

/** Swap strike by hand (both batters must be in). */
export function swapStrike(match: Match): Match {
  if (!match.striker || !match.nonStriker) return match;
  return { ...match, striker: match.nonStriker, nonStriker: match.striker };
}

export { isWicketBall };
