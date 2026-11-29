// Super over: one over each, two wickets, created from a tied match.
import { deepClone, otherTeam } from './format.ts';
import type { BattingLine, BowlingLine, Innings, Match, PlayerId } from './types.ts';

export const SUPER_OVER_MAX_BALLS = 6;
export const SUPER_OVER_MAX_WICKETS = 2;

export function emptyInnings(): Innings {
  return {
    runs: 0, wickets: 0, balls: 0,
    batting: [], bowling: [],
    extras: { wd: 0, nb: 0 }, ballLog: [], catches: [], catchDrops: [],
    partnerships: [], fallOfWickets: [],
  };
}

export function emptyBattingLine(pid: PlayerId): BattingLine {
  return { pid, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
}

export function emptyBowlingLine(pid: PlayerId): BowlingLine {
  return { pid, runs: 0, wickets: 0, balls: 0 };
}

/** A new super-over match from a tied match. The side that batted second bats first. */
export function createSuperOver(parentMatch: Match, sequence = 1): Match {
  const battingFirst = parentMatch.bowling1stTeam;
  const battingSecond = otherTeam(battingFirst);
  return {
    matchId: parentMatch.id || null,
    sequence,
    status: 'play',
    superOverMode: true,
    totalOvers: 1,
    maxOvBowler: 1,
    maxWickets: SUPER_OVER_MAX_WICKETS,
    battingFirst,
    battingSecond,
    bowling1stTeam: battingSecond,
    warriors: [...(parentMatch.warriors || [])],
    hustlers: [...(parentMatch.hustlers || [])],
    warriorsCaptain: parentMatch.warriorsCaptain,
    hustlersCaptain: parentMatch.hustlersCaptain,
    commonPlayer: parentMatch.commonPlayer,
    innings: 0,
    battingTeam: battingFirst,
    inn1: emptyInnings(),
    inn2: emptyInnings(),
    striker: null,
    nonStriker: null,
    currentBowler: null,
    lastBowler: null,
    overBalls: [],
    phase: 'play',
    result: null,
    createdAt: new Date().toISOString(),
  };
}

export function isSuperOverMode(match: Match | null | undefined): boolean {
  return !!match?.superOverMode;
}

/** A super over waits for a non-striker only before its first wicket. */
export function superOverNeedsNonStriker(match: Match): boolean {
  if (!match.striker || match.nonStriker) return false;
  const inn = match.innings === 0 ? match.inn1 : match.inn2;
  return (inn?.wickets || 0) < 1;
}

export function endSuperOverMatch(so: Match): Match {
  const m = deepClone(so);
  m.phase = 'done';
  m.status = 'complete';
  const inn1Runs = m.inn1.runs;
  const inn2Runs = m.inn2.runs;
  const inn1Team = m.battingFirst as Match['battingTeam'];
  const inn2Team = m.battingSecond as Match['battingTeam'];

  if (inn2Runs > inn1Runs) {
    const diff = inn2Runs - inn1Runs;
    m.result = { winner: inn2Team, margin: `${diff} run${diff !== 1 ? 's' : ''}` };
  } else if (inn1Runs > inn2Runs) {
    const diff = inn1Runs - inn2Runs;
    m.result = { winner: inn1Team, margin: `${diff} run${diff !== 1 ? 's' : ''}` };
  } else {
    m.result = { winner: 'Tie', margin: 'Super Over tied' };
    m.status = 'tied';
  }
  m.completedAt = new Date().toISOString();
  return m;
}

/** The parent match with the super over's result: "Warriors won by 4 runs (Super Over)". */
export function applySuperOverToParent(parentMatch: Match, superOver: Match): Match {
  const base: Match = { ...parentMatch, phase: 'review' };
  if (!superOver.result || superOver.result.winner === 'Tie') {
    return { ...base, result: { winner: 'Tie', margin: superOver.result?.margin || 'Super Over tied' } };
  }
  return { ...base, result: { winner: superOver.result.winner, margin: `${superOver.result.margin} (Super Over)` } };
}

export function superOverLabel(so: Match | null | undefined): string {
  const n = so?.sequence || 1;
  return n === 1 ? 'Super Over' : `Super Over ${n}`;
}
