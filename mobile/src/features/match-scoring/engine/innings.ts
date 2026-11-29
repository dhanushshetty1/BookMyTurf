// Partnerships, fall of wickets and scorecard rows for one innings.
import { EMPTY, teamIds } from './format.ts';
import type {
  Ball, BatterShare, BattingLine, BowlingLine, FallOfWicket, Innings, Match, Partnership, PlayerId,
} from './types.ts';

/** True when a batter was dismissed on this ball: a wicket ball, or a run out / stumping off an extra. */
export function isWicketBall(ball: Ball | null | undefined): boolean {
  return !!ball && (ball.type === 'W' || !!ball.dismissedPid);
}

/** Counts toward the over. Uses the ball's own flag (retired / timed out are not balls). */
export function isLegalBall(ball: Ball | null | undefined): boolean {
  if (!ball) return false;
  if (typeof ball.legal === 'boolean') return ball.legal;
  return ball.type !== 'WD' && ball.type !== 'NB';
}

/** Catch takers for an innings (one entry per catch), read from the ball log. */
export function inningsCatches(inn: Innings | null | undefined): PlayerId[] {
  const log = inn?.ballLog || [];
  if (!log.length) return inn?.catches || [];
  return log.filter(b => b.dismissal === 'caught' && b.fielderPid).map(b => b.fielderPid as PlayerId);
}

/** Runs added to the team total by one ball. */
export function ballTeamRuns(ball: Ball | null | undefined): number {
  if (!ball) return 0;
  if (ball.type === 'WD' || ball.type === 'NB') return 1 + (ball.runs || 0);
  return ball.runs || 0;
}

/** Runs of one ball that go in the partnership's extras column. */
export function ballPartnershipExtras(ball: Ball | null | undefined): number {
  if (!ball) return 0;
  if (ball.type === 'WD' || ball.type === 'B') return ballTeamRuns(ball);
  // No-ball: runs off the bat belong to the batter; only the penalty (plus byes) is extras.
  if (ball.type === 'NB') return ball.nbRuns === 'bye' ? ballTeamRuns(ball) : 1;
  return 0;
}

export function ensureInningsStats(inn: Innings): void {
  if (!inn.partnerships) inn.partnerships = [];
  if (!inn.fallOfWickets) inn.fallOfWickets = [];
}

/** Over and ball-in-over (1-based) from the innings' legal ball count. */
export function overBallFromLegalCount(legalBalls: number): { over: number; ball: number } {
  if (!legalBalls) return { over: 0, ball: 0 };
  return {
    over: Math.floor((legalBalls - 1) / 6) + 1,
    ball: ((legalBalls - 1) % 6) + 1,
  };
}

/** Crease players as a stable pair (sorted ids; solo when last man). */
function partnershipPair(striker: PlayerId | null, nonStriker: PlayerId | null) {
  if (!striker) return null;
  if (!nonStriker) return { batter1Pid: striker, batter2Pid: null };
  const [batter1Pid, batter2Pid] = [striker, nonStriker].sort() as [PlayerId, PlayerId];
  return { batter1Pid, batter2Pid };
}

function remainingBatters(match: Match, inn: Innings): PlayerId[] {
  const ids = teamIds(match, match.battingTeam);
  const outPids = new Set((inn?.batting || []).filter(b => b.out).map(b => b.pid));
  return ids.filter(pid => !outPids.has(pid));
}

/** True when the lone batter at the crease is the last one left (not waiting for a partner). */
function isSoloCrease(match: Match, inn: Innings, striker: PlayerId | null, nonStriker: PlayerId | null): boolean {
  if (!striker || nonStriker) return false;
  return remainingBatters(match, inn).length === 1;
}

function isEmptyPartnership(p: Partnership): boolean {
  return !p.batter2Pid && !p.runs && !p.balls && !(p.extras || 0);
}

/** Drop a striker-only placeholder row opened before the non-striker was picked. */
function prunePlaceholderSolo(inn: Innings, striker: PlayerId): void {
  const list = inn.partnerships as Partnership[];
  const last = list[list.length - 1];
  if (last && last.batter1Pid === striker && isEmptyPartnership(last)) list.pop();
}

/** Partnership identity — who is on strike does not matter. */
function partnershipKey(striker: PlayerId | null, nonStriker: PlayerId | null): string {
  const pair = partnershipPair(striker, nonStriker);
  if (!pair) return '';
  if (!pair.batter2Pid) return `${pair.batter1Pid}|solo`;
  return `${pair.batter1Pid}|${pair.batter2Pid}`;
}

/** Open or continue the partnership for the pair (or the last man) at the crease. Mutates `inn`. */
export function syncPartnershipAtCrease(
  inn: Innings, striker: PlayerId | null, nonStriker: PlayerId | null, match: Match | null = null,
): void {
  ensureInningsStats(inn);
  if (!striker) return;
  const solo = !nonStriker && !!match && isSoloCrease(match, inn, striker, nonStriker);
  if (!nonStriker && !solo) return;

  if (nonStriker) prunePlaceholderSolo(inn, striker);

  const list = inn.partnerships as Partnership[];
  const last = list[list.length - 1];
  const key = partnershipKey(striker, nonStriker);
  if (last && partnershipKey(last.batter1Pid, last.batter2Pid) === key) return;
  const pair = partnershipPair(striker, nonStriker)!;
  list.push({
    ...pair, runs: 0, balls: 0, extras: 0,
    batter1Runs: 0, batter1Balls: 0, batter2Runs: 0, batter2Balls: 0,
  });
}

function hasBatterShares(p: Partnership | null | undefined): boolean {
  return typeof p?.batter1Runs === 'number';
}

/**
 * Add one delivery to the current partnership. Mutates `inn`.
 * @param strike the striker's runs off the bat and ball faced on it
 */
export function addToCurrentPartnership(
  inn: Innings, runs: number, legal: boolean, extrasRuns = 0,
  strike: { pid: PlayerId | null; runs: number; balls: number } | null = null,
): void {
  ensureInningsStats(inn);
  const list = inn.partnerships as Partnership[];
  if (!list.length) return;
  const cur = list[list.length - 1];
  cur.runs += runs;
  cur.extras = (cur.extras || 0) + extrasRuns;
  if (legal) cur.balls += 1;
  if (!strike?.pid || !hasBatterShares(cur)) return;
  if (strike.pid === cur.batter1Pid) {
    cur.batter1Runs = (cur.batter1Runs || 0) + (strike.runs || 0);
    cur.batter1Balls = (cur.batter1Balls || 0) + (strike.balls || 0);
  } else if (strike.pid === cur.batter2Pid) {
    cur.batter2Runs = (cur.batter2Runs || 0) + (strike.runs || 0);
    cur.batter2Balls = (cur.batter2Balls || 0) + (strike.balls || 0);
  }
}

/**
 * Each batter's share of a two-batter partnership, the one who came in first first;
 * null when not recorded (older matches, last man alone).
 */
export function getPartnershipShares(p: Partnership | null | undefined, inn: Innings | null | undefined): [BatterShare, BatterShare] | null {
  if (!p?.batter2Pid || !hasBatterShares(p)) return null;
  const shares: [BatterShare, BatterShare] = [
    { pid: p.batter1Pid, runs: p.batter1Runs || 0, balls: p.batter1Balls || 0 },
    { pid: p.batter2Pid, runs: p.batter2Runs || 0, balls: p.batter2Balls || 0 },
  ];
  const order = (inn?.batting || []).map(b => b.pid);
  const rank = (pid: PlayerId) => { const i = order.indexOf(pid); return i < 0 ? order.length : i; };
  return shares.sort((a, b) => rank(a.pid) - rank(b.pid));
}

/** Mutates `inn`. Call after inn.wickets / runs / balls are updated for the ball. */
export function recordFallOfWicket(inn: Innings, batterPid: PlayerId): void {
  ensureInningsStats(inn);
  const { over, ball } = overBallFromLegalCount(inn.balls);
  (inn.fallOfWickets as FallOfWicket[]).push({ wicket: inn.wickets, score: inn.runs, batterPid, over, ball });
}

/** Keep the partnership list in step when crease players change (e.g. after picking a batter). */
export function touchPartnershipFromMatch(match: Match): Match {
  if (!match) return match;
  const inn = match.innings === 0 ? match.inn1 : match.inn2;
  if (!inn) return match;
  syncPartnershipAtCrease(inn, match.striker, match.nonStriker, match);
  return match.innings === 0 ? { ...match, inn1: inn } : { ...match, inn2: inn };
}

/**
 * Replay the ball log to rebuild partnerships and fall of wickets (matches saved
 * before these were stored). Uses batting order as the order players came in.
 */
export function deriveInningsStatsFromBallLog(inn: Innings): { partnerships: Partnership[]; fallOfWickets: FallOfWicket[] } {
  const ballLog = inn?.ballLog || [];
  const battingOrder = (inn?.batting || []).map(b => b.pid).filter(Boolean);
  if (!ballLog.length || !battingOrder.length) return { partnerships: [], fallOfWickets: [] };

  let striker: PlayerId | null = battingOrder[0] ?? null;
  let nonStriker: PlayerId | null = battingOrder[1] ?? null;
  const waiting = battingOrder.slice(2);
  let teamRuns = 0;
  let legalBalls = 0;
  let overLegal = 0;
  let wicketCount = 0;
  const partnerships: Partnership[] = [];
  const fallOfWickets: FallOfWicket[] = [];
  const outPids = new Set<PlayerId>();

  const isSoloCreaseReplay = () => {
    if (!striker || nonStriker) return false;
    return battingOrder.filter(pid => !outPids.has(pid)).length === 1;
  };

  const openPartnership = () => {
    if (!striker) return;
    if (!nonStriker && !isSoloCreaseReplay()) return;
    const key = partnershipKey(striker, nonStriker);
    const last = partnerships[partnerships.length - 1];
    if (last && partnershipKey(last.batter1Pid, last.batter2Pid) === key) return;
    partnerships.push({ ...partnershipPair(striker, nonStriker)!, runs: 0, balls: 0, extras: 0 });
  };

  const addPartnership = (ball: Ball) => {
    if (!striker) return;
    openPartnership();
    const cur = partnerships[partnerships.length - 1];
    if (!cur) return;
    cur.runs += ballTeamRuns(ball);
    cur.extras += ballPartnershipExtras(ball);
    if (ball.legal) cur.balls += 1;
  };

  const afterWicket = (dismissed: PlayerId) => {
    outPids.add(dismissed);
    const survivor = dismissed === striker ? nonStriker : striker;
    if (dismissed === striker) striker = null;
    else nonStriker = null;

    const available = battingOrder.filter(pid => !outPids.has(pid));
    if (available.length === 1) {
      striker = available[0];
      nonStriker = null;
      openPartnership();
      return;
    }
    if (!waiting.length) {
      if (striker === null && nonStriker !== null && available.length === 1) {
        striker = nonStriker;
        nonStriker = null;
        openPartnership();
      }
      return;
    }
    const incoming = waiting.shift() as PlayerId;
    if (dismissed === striker || striker === null) {
      striker = incoming;
      if (!nonStriker && survivor) nonStriker = survivor;
    } else {
      nonStriker = incoming;
    }
    openPartnership();
  };

  openPartnership();

  for (const ball of ballLog) {
    const runs = ballTeamRuns(ball);
    teamRuns += runs;
    addPartnership(ball);

    if (isWicketBall(ball)) {
      wicketCount += 1;
      const dismissed = (ball.dismissedPid || striker) as PlayerId;
      if (ball.legal) { legalBalls += 1; overLegal += 1; }
      // Ends swap on odd completed runs only when the striker is run out
      // (on a wide / no-ball, completed runs exclude the 1-run penalty).
      const completedRuns = ball.type === 'NB' || ball.type === 'WD' ? (ball.runs || 0) : runs;
      if (ball.dismissal === 'run_out' && nonStriker !== null && completedRuns % 2 === 1 && dismissed === striker) {
        [striker, nonStriker] = [nonStriker, striker];
      }
      const { over, ball: ballInOver } = overBallFromLegalCount(legalBalls);
      fallOfWickets.push({ wicket: wicketCount, score: teamRuns, batterPid: dismissed, over, ball: ballInOver });
      afterWicket(dismissed);
    } else if (ball.legal) {
      legalBalls += 1;
      overLegal += 1;
      if (nonStriker !== null && runs % 2 === 1) [striker, nonStriker] = [nonStriker, striker];
    } else if (nonStriker !== null && runs % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    if (ball.legal && overLegal >= 6) {
      if (striker && nonStriker) [striker, nonStriker] = [nonStriker, striker];
      overLegal = 0;
    }
  }

  return { partnerships, fallOfWickets };
}

/**
 * Partnerships of an innings. With `match` (its innings / battingTeam set to this
 * innings), empty placeholder rows are left out.
 */
export function getInningsPartnerships(inn: Innings | null | undefined, match: Match | null = null): Partnership[] {
  if (!inn) return [];
  let list: Partnership[] = [];
  if (inn.partnerships?.length) list = inn.partnerships;
  else if (inn.ballLog?.length) list = deriveInningsStatsFromBallLog(inn).partnerships;
  if (!match || !list.length) return list;
  return list.filter(p => {
    if (p.batter2Pid || p.runs || p.balls || p.extras) return true;
    return isSoloCrease(match, inn, p.batter1Pid, null);
  });
}

export function getInningsFallOfWickets(inn: Innings | null | undefined): FallOfWicket[] {
  if (!inn) return [];
  if (inn.fallOfWickets?.length) return inn.fallOfWickets;
  if (inn.ballLog?.length) return deriveInningsStatsFromBallLog(inn).fallOfWickets;
  return [];
}

/** "4.3", or EMPTY. */
export function formatFowOverBall(fow: FallOfWicket | null | undefined): string {
  if (!fow) return EMPTY;
  if (fow.over != null && fow.ball != null) return `${fow.over}.${fow.ball}`;
  return EMPTY;
}

/**
 * Batting card rows: batters in the order they came in, then the rest of the side
 * in pick order as `yetToBat` rows.
 */
export function getBattingCardRows(inn: Innings | null | undefined, ids: PlayerId[] = []): BattingLine[] {
  const batting = inn?.batting || [];
  const cameIn = new Set(batting.map(b => b.pid));
  const upcoming = (ids || [])
    .filter(pid => pid && !cameIn.has(pid))
    .map(pid => ({ pid, runs: 0, balls: 0, fours: 0, sixes: 0, out: false, yetToBat: true }));
  return [...batting, ...upcoming];
}

/** Bowlers who have bowled (a ball, or runs off wides), most balls first; ties keep the order they came on. */
export function getBowlingCardRows(bowling: BowlingLine[] | null | undefined): BowlingLine[] {
  return (bowling || [])
    .map((b, order) => ({ b, order }))
    .filter(({ b }) => (b.balls || 0) > 0 || (b.runs || 0) > 0)
    .sort((x, y) => ((y.b.balls || 0) - (x.b.balls || 0)) || (x.order - y.order))
    .map(({ b }) => b);
}
