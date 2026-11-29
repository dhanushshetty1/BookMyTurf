// Card tab: batting, partnerships, fall of wickets and bowling for an innings.
import { innings1BattingTeam, isNotOutBatsman } from '../engine.ts';
import { findWicketBall, formatDismissal } from '../dismissal.ts';
import {
  fmtBowlingEconomy, fmtBowlingStrikeRate, fmtOvers, fmtStrikeRate, otherTeam, teamIds, totalExtras,
} from '../format.ts';
import {
  formatFowOverBall, getBattingCardRows, getBowlingCardRows, getInningsFallOfWickets, getInningsPartnerships,
  getPartnershipShares,
} from '../innings.ts';
import type { BatterShare, Innings, Match, NameFn, PlayerId, TeamName } from '../types.ts';

export interface BattingRow {
  pid: PlayerId;
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  sr: string;
  /** "batting" · "not out" · "c Kiran b Ravi" … */
  status: string;
  /** " *" for the striker (live) or every not-out batter (finished innings), else "". */
  mark: string;
  onStrike: boolean;
  out: boolean;
}

export interface PartnershipRow {
  batter1Pid: PlayerId;
  batter2Pid: PlayerId | null;
  /** "Ravi & Kiran" or "Ravi (last man)" */
  label: string;
  runs: number;
  balls: number;
  extras: number;
  /** Each batter's runs and balls, the one who came in first first; null when not recorded. */
  shares: (BatterShare & { name: string })[] | null;
}

export interface FallOfWicketRow {
  wicket: number;
  score: number;
  batterPid: PlayerId;
  name: string;
  /** "4.3" */
  over: string;
}

export interface BowlingRow {
  pid: PlayerId;
  name: string;
  overs: string;
  runs: number;
  wickets: number;
  economy: string;
  strikeRate: string;
}

export interface InningsCard {
  inningsNumber: 1 | 2;
  battingTeam: TeamName;
  bowlingTeam: TeamName;
  /** Batters who came in, in order. */
  batting: BattingRow[];
  /** The rest of the side: "Yet to bat" (live) / "Did not bat". */
  waiting: { label: 'Yet to bat' | 'Did not bat'; names: string[]; pids: PlayerId[] };
  /** "Dropped: Ravi, Kiran ×2", or "". */
  dropsText: string;
  extras: { total: number; wides: number; noBalls: number; byes: number };
  total: { runs: number; wickets: number; overs: string; text: string };
  partnerships: PartnershipRow[];
  fallOfWickets: FallOfWicketRow[];
  bowling: BowlingRow[];
}

/** "Dropped: A, B ×2", or "". */
export function catchDropsText(inn: Innings, nameFn: NameFn): string {
  const drops = (inn?.ballLog || []).filter(b => b.type === 'CD' && b.dropPid);
  const pids = drops.length ? drops.map(b => b.dropPid as PlayerId) : (inn?.catchDrops || []);
  if (!pids.length) return '';
  const byPid: Record<string, number> = {};
  pids.forEach(pid => { byPid[pid] = (byPid[pid] || 0) + 1; });
  const items = Object.entries(byPid).map(([pid, n]) => `${nameFn(pid)}${n > 1 ? ` ×${n}` : ''}`).join(', ');
  return `Dropped: ${items}`;
}

/**
 * The scorecard of one innings.
 * @param ctx  the match with `innings` / `battingTeam` set to this innings
 * @param live the innings in progress: marks the batters at the crease as batting
 */
function buildInningsCard(ctx: Match, inn: Innings, nameOf: NameFn, live: boolean): InningsCard {
  const batTeam = ctx.battingTeam;
  // A super over sends in 3 batters at most, so the rest of the squad is not listed.
  const rows = getBattingCardRows(inn, ctx.superOverMode ? [] : teamIds(ctx, batTeam));
  const atCrease = (pid: PlayerId) => live && (pid === ctx.striker || pid === ctx.nonStriker);
  const batted = rows.filter(b => b.balls || b.out || atCrease(b.pid));
  const waiting = rows.filter(b => !batted.includes(b));
  const crease = live ? { striker: ctx.striker, nonStriker: ctx.nonStriker } : undefined;

  const batting: BattingRow[] = batted.map(b => {
    const onStrike = live && b.pid === ctx.striker;
    const notOut = isNotOutBatsman(b, crease);
    let status: string;
    if (atCrease(b.pid)) status = 'batting';
    else if (notOut) status = 'not out';
    else status = formatDismissal(findWicketBall(inn, b.pid), nameOf);
    return {
      pid: b.pid, name: nameOf(b.pid),
      runs: b.runs, balls: b.balls, fours: b.fours || 0, sixes: b.sixes || 0,
      sr: fmtStrikeRate(b.runs, b.balls),
      status,
      mark: (live ? onStrike : notOut) ? ' *' : '',
      onStrike,
      out: !!b.out,
    };
  });

  const partnerships: PartnershipRow[] = getInningsPartnerships(inn, ctx).map(p => {
    const shares = getPartnershipShares(p, inn);
    return {
      batter1Pid: p.batter1Pid,
      batter2Pid: p.batter2Pid,
      label: p.batter2Pid ? `${nameOf(p.batter1Pid)} & ${nameOf(p.batter2Pid)}` : `${nameOf(p.batter1Pid)} (last man)`,
      runs: p.runs, balls: p.balls, extras: p.extras || 0,
      shares: shares ? shares.map(s => ({ ...s, name: nameOf(s.pid) })) : null,
    };
  });

  return {
    inningsNumber: ctx.innings === 0 ? 1 : 2,
    battingTeam: batTeam,
    bowlingTeam: otherTeam(batTeam),
    batting,
    waiting: { label: live ? 'Yet to bat' : 'Did not bat', names: waiting.map(b => nameOf(b.pid)), pids: waiting.map(b => b.pid) },
    dropsText: catchDropsText(inn, nameOf),
    extras: { total: totalExtras(inn), wides: inn.extras?.wd || 0, noBalls: inn.extras?.nb || 0, byes: inn.extras?.b || 0 },
    total: {
      runs: inn.runs, wickets: inn.wickets, overs: fmtOvers(inn.balls),
      text: `${inn.runs}/${inn.wickets} (${fmtOvers(inn.balls)} ov)`,
    },
    partnerships,
    fallOfWickets: getInningsFallOfWickets(inn).map(w => ({
      wicket: w.wicket, score: w.score, batterPid: w.batterPid, name: nameOf(w.batterPid), over: formatFowOverBall(w),
    })),
    bowling: getBowlingCardRows(inn.bowling).map(b => ({
      pid: b.pid, name: nameOf(b.pid),
      overs: fmtOvers(b.balls), runs: b.runs, wickets: b.wickets,
      economy: fmtBowlingEconomy(b.runs, b.balls),
      strikeRate: fmtBowlingStrikeRate(b.balls, b.wickets),
    })),
  };
}

/** Live Card tab: the innings in progress, with the crease marked. */
export function liveScorecard(match: Match, nameOf: NameFn): InningsCard {
  const inn = match.innings === 0 ? match.inn1 : match.inn2;
  return buildInningsCard(match, inn, nameOf, match.phase === 'play');
}

/** One innings (0 or 1) as a finished card. Works during the break and after the match. */
export function inningsScorecard(match: Match, innings: 0 | 1, nameOf: NameFn): InningsCard {
  const team1 = innings1BattingTeam(match);
  const battingTeam = innings === 0 ? team1 : otherTeam(team1);
  const inn = innings === 0 ? match.inn1 : match.inn2;
  const live = match.phase === 'play' && match.innings === innings;
  return buildInningsCard({ ...match, innings, battingTeam }, inn, nameOf, live);
}

/** Both innings (the second only once it has started or the match is over). */
export function matchScorecard(match: Match, nameOf: NameFn): InningsCard[] {
  const cards = [inningsScorecard(match, 0, nameOf)];
  const inn2Started = match.inn2?.ballLog?.length > 0 || match.inn2?.batting?.length > 0;
  if (inn2Started || match.phase === 'done' || match.phase === 'review') cards.push(inningsScorecard(match, 1, nameOf));
  return cards;
}
