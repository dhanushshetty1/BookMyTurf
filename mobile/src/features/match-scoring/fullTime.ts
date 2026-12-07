// "Full time" (design/more-moments, screen 26): the two totals, who won, the
// result line and the match's top performer, plus the text to share. Pure TypeScript: the
// website's live viewer uses it too (client/src/pages/Live/cricket.ts).
import { matchScorecard, plural } from './engine/index.ts';
import { matchStatus, nameOfFor, resultLine, teamLabel } from './teams.ts';
import type { ScoredMatch } from './types';

export interface FullTimeSide { name: string; runs: number; wickets: number; overs: string; won: boolean }

export interface FullTime {
  /** Batting first, then the chase. */
  sides: FullTimeSide[];
  /** "Strikers won by 12 runs". */
  result: string;
  winner: string | null;
  tie: boolean;
  totalOvers: number;
  /** The best all-round game (runs, and 20 for each wicket), or null when nobody scored or took a wicket. */
  top: { name: string; line: string } | null;
}

/** The full-time summary of a finished match; null while it's on, or when it was abandoned. */
export function fullTimeOf(record: ScoredMatch): FullTime | null {
  const match = record.match;
  if (matchStatus(record) !== 'done' || !match.result || match.result.abandoned) return null;
  const cards = matchScorecard(match, nameOfFor(record));
  const winnerTeam = match.result.winner && match.result.winner !== 'Tie' ? match.result.winner : null;
  const sides = cards.map((card) => ({
    name: teamLabel(record, card.battingTeam),
    runs: card.total.runs,
    wickets: card.total.wickets,
    overs: card.total.overs,
    won: card.battingTeam === winnerTeam,
  }));

  const players = new Map<string, { name: string; runs: number; balls: number; batted: boolean; wickets: number; conceded: number; overs: string }>();
  const entry = (pid: string, name: string) => {
    const known = players.get(pid) ?? { name, runs: 0, balls: 0, batted: false, wickets: 0, conceded: 0, overs: '' };
    players.set(pid, known);
    return known;
  };
  for (const card of cards) {
    for (const row of card.batting) {
      const p = entry(row.pid, row.name);
      p.runs += row.runs;
      p.balls += row.balls;
      p.batted = true;
    }
    for (const row of card.bowling) {
      const p = entry(row.pid, row.name);
      p.wickets += row.wickets;
      p.conceded += row.runs;
      p.overs = row.overs;
    }
  }
  const best = [...players.values()]
    .map((p) => ({ ...p, points: p.runs + 20 * p.wickets }))
    .filter((p) => p.points > 0)
    .sort((a, b) => b.points - a.points)[0];
  const top = best ? {
    name: best.name,
    line: [
      best.batted && best.runs > 0 && `${best.runs} (${best.balls})`,
      best.wickets > 0 && (best.batted && best.runs > 0 ? plural(best.wickets, 'wicket') : `${best.wickets}/${best.conceded} (${best.overs} ov)`),
    ].filter(Boolean).join(' · '),
  } : null;

  return {
    sides,
    result: resultLine(record),
    winner: winnerTeam ? teamLabel(record, winnerTeam) : null,
    tie: match.result.winner === 'Tie',
    totalOvers: match.totalOvers,
    top,
  };
}

/** What "Share scorecard" sends: the totals, the result and how to watch it again. */
export function fullTimeShareText(record: ScoredMatch, fullTime: FullTime, watchCode?: string | null, webUrl?: string) {
  const title = `${record.teamNames.Warriors} v ${record.teamNames.Hustlers}`;
  return [
    `${title}${record.booking.turfName ? ` at ${record.booking.turfName}` : ''}: full time`,
    ...fullTime.sides.map((s) => `${s.name} ${s.runs}/${s.wickets} (${s.overs})`),
    fullTime.result,
    fullTime.top ? `Top performer: ${fullTime.top.name}, ${fullTime.top.line}` : null,
    watchCode ? `Full scorecard: ${webUrl ? `${webUrl}/live/${watchCode}` : `match code ${watchCode} in the TurfArena app`}` : null,
  ].filter(Boolean).join('\n');
}
