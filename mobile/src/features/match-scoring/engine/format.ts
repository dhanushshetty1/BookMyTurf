// Number formatting and small shared helpers.
import type { Innings, Match, MatchResult, TeamName } from './types.ts';

/** The one placeholder for a stat with no value (en dash). */
export const EMPTY = '–';

export const TEAMS: readonly [TeamName, TeamName] = ['Warriors', 'Hustlers'];

export function otherTeam(team: TeamName): TeamName {
  return team === 'Warriors' ? 'Hustlers' : 'Warriors';
}

/** Player ids of a team in this match. */
export function teamIds(match: Pick<Match, 'warriors' | 'hustlers'>, team: TeamName): string[] {
  return (team === 'Warriors' ? match.warriors : match.hustlers) || [];
}

export function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Legal balls → "4.3". */
export function fmtOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

/** Bowling figures "overs-runs-wickets". */
export function fmtFigures(b: { balls: number; runs: number; wickets: number }): string {
  return `${fmtOvers(b.balls)}-${b.runs}-${b.wickets}`;
}

/** Wides + no-balls + byes. The one extras figure shown in the UI. */
export function totalExtras(inn: Innings | null | undefined): number {
  return (inn?.extras?.wd || 0) + (inn?.extras?.nb || 0) + (inn?.extras?.b || 0);
}

/** Batting strike rate, whole number ("600"), or EMPTY before a ball is faced. */
export function fmtStrikeRate(runs: number, balls: number): string {
  return balls > 0 ? ((runs / balls) * 100).toFixed(0) : EMPTY;
}

/** Runs per over, 1 decimal ("36.0"). */
export function fmtBowlingEconomy(runs: number, balls: number): string {
  return balls > 0 ? ((runs / balls) * 6).toFixed(1) : EMPTY;
}

/** Balls per wicket, 1 decimal. */
export function fmtBowlingStrikeRate(balls: number, wickets: number): string {
  return wickets > 0 ? (balls / wickets).toFixed(1) : EMPTY;
}

/** Runs per wicket, 1 decimal. */
export function fmtBowlingAverage(runs: number, wickets: number): string {
  return wickets > 0 ? (runs / wickets).toFixed(1) : EMPTY;
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

export function isAbandoned(result: MatchResult | null | undefined): boolean {
  return !!result?.abandoned;
}

/**
 *   win       → { icon: '🏆', title: 'Warriors', sub: 'won by 5 runs' }
 *   tie       → { icon: '🤝', title: 'Match tied', sub: 'match tied' }
 *   abandoned → { icon: '🏏', title: 'Match abandoned', sub: 'No result' }
 */
export function resultHeadline(result: MatchResult | null | undefined) {
  if (isAbandoned(result)) return { icon: '🏏', title: 'Match abandoned', sub: 'No result', kind: 'abandoned' as const };
  if (result?.winner === 'Tie') return { icon: '🤝', title: 'Match tied', sub: result.margin || '', kind: 'tie' as const };
  return { icon: '🏆', title: result?.winner || '', sub: result?.margin ? `won by ${result.margin}` : '', kind: 'win' as const };
}

/** "Warriors won by 5 runs" / "Match tied · match tied" / "Match abandoned · No result". */
export function fmtResultLine(result: MatchResult | null | undefined): string {
  const h = resultHeadline(result);
  if (h.kind === 'win') return `${h.title} ${h.sub}`.trim();
  return h.sub ? `${h.title} · ${h.sub}` : h.title;
}
