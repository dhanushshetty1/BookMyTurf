// Overs tab: over-by-over rows, the over in progress first.
import { innings1BattingTeam } from '../engine.ts';
import { otherTeam } from '../format.ts';
import { isLegalBall, isWicketBall } from '../innings.ts';
import type { Ball, Innings, Match, TeamName } from '../types.ts';
import { ballChip, type BallChip } from './ballChip.ts';

/** An over this expensive is highlighted. */
export const BIG_OVER = 10;

export interface OverGroup {
  balls: Ball[];
  runs: number;
  wickets: number;
  legal: number;
  /** The over is not finished. */
  partial?: boolean;
}

/** Group a ball log into overs (6 legal balls each). The last one may be partial. */
export function getOversFromBallLog(ballLog: Ball[] | null | undefined): OverGroup[] {
  const overs: OverGroup[] = [];
  let cur: OverGroup = { balls: [], runs: 0, wickets: 0, legal: 0 };
  for (const ball of ballLog || []) {
    cur.balls.push(ball);
    if (ball.type === 'WD' || ball.type === 'NB') cur.runs += 1 + (ball.runs || 0);
    else cur.runs += ball.runs || 0;
    if (isWicketBall(ball)) cur.wickets += 1;
    if (ball.legal) {
      cur.legal += 1;
      if (cur.legal === 6) {
        overs.push({ ...cur });
        cur = { balls: [], runs: 0, wickets: 0, legal: 0 };
      }
    }
  }
  if (cur.balls.length > 0) overs.push({ ...cur, partial: true });
  return overs;
}

export interface OverRow {
  /** 1-based over number. */
  number: number;
  chips: BallChip[];
  /** Legal balls still to come (only on the live over). */
  emptySlots: number;
  runs: number;
  wickets: number;
  /** Score at the end of this over, "54/6". */
  score: string;
  big: boolean;
  live: boolean;
}

export interface OversView {
  team: TeamName;
  /** Newest first when built with newestFirst (live tab). */
  rows: OverRow[];
  /** Runs per over, oldest first (for a chart). */
  runsPerOver: number[];
}

function buildRows(overs: OverGroup[], live: OverGroup | null): OverRow[] {
  let runs = 0;
  let wickets = 0;
  const row = (number: number, over: OverGroup, isLive: boolean): OverRow => ({
    number,
    chips: over.balls.map(ballChip),
    emptySlots: isLive ? Math.max(0, 6 - over.balls.filter(isLegalBall).length) : 0,
    runs: over.runs,
    wickets: over.wickets,
    score: `${runs}/${wickets}`,
    big: over.runs >= BIG_OVER,
    live: isLive,
  });
  const rows = overs.map((over, i) => {
    runs += over.runs;
    wickets += over.wickets;
    return row(i + 1, over, false);
  });
  if (live) {
    runs += live.runs;
    wickets += live.wickets;
    rows.push(row(overs.length + 1, live, true));
  }
  return rows;
}

/** Overs of one innings, finished (oldest first). */
export function inningsOvers(inn: Innings, team: TeamName): OversView {
  const overs = getOversFromBallLog(inn?.ballLog || []);
  return { team, rows: buildRows(overs, null), runsPerOver: overs.map(o => o.runs) };
}

/** Live Overs tab: the innings in progress, newest first, the current over marked live. */
export function liveOvers(match: Match): OversView {
  const inn = match.innings === 0 ? match.inn1 : match.inn2;
  const overs = getOversFromBallLog(inn.ballLog || []);
  const completed = overs.filter(o => !o.partial);
  // The over in progress comes from the log; overBalls is only a fallback for an empty log.
  const fallback = !overs.length ? (match.overBalls || []) : [];
  const live = overs.find(o => o.partial)
    || (fallback.length ? { ...getOversFromBallLog(fallback)[0], balls: fallback } : null);
  const rows = buildRows(completed, live).reverse();
  return { team: match.battingTeam, rows, runsPerOver: [...completed, ...(live ? [live] : [])].map(o => o.runs) };
}

/** Both innings, oldest over first (match summary). */
export function matchOvers(match: Match): OversView[] {
  const team1 = innings1BattingTeam(match);
  const out = [inningsOvers(match.inn1, team1)];
  if (match.inn2?.ballLog?.length) out.push(inningsOvers(match.inn2, otherTeam(team1)));
  return out;
}
