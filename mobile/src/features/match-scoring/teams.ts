// Maps the engine's fixed sides and player ids to the names typed at setup.
import {
  applySuperOverToParent, fmtOvers, fmtResultLine, innings1BattingTeam, otherTeam, TEAMS,
  type Match, type NameFn, type ScoreView, type TeamName,
} from './engine/index.ts';
import type { MatchStatus, MatchSummary, ScoredMatch } from './types';

export const TEAM_NAME_MAX = 24;
export const PLAYER_NAME_MAX = 24;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 15;

export const nameOfFor = (record: Pick<ScoredMatch, 'players'>): NameFn => (pid) => record.players[pid] || 'Player';

export const teamLabel = (record: Pick<ScoredMatch, 'teamNames'>, team: TeamName | null | undefined) =>
  (team && record.teamNames[team]) || team || '';

const TEAM_WORD = new RegExp(`\\b(${TEAMS.join('|')})\\b`, 'g');

/** Engine sentences name the sides "Warriors" / "Hustlers"; show the real team names instead. */
export const withTeamNames = (record: Pick<ScoredMatch, 'teamNames'>, text: string) =>
  text.replace(TEAM_WORD, (team) => teamLabel(record, team as TeamName));

/** The match being scored right now: a super over in progress, otherwise the main match. */
export const activeMatch = (record: ScoredMatch): Match =>
  record.superOver && !isFinished(record.superOver) ? record.superOver : record.match;

/**
 * The match the scorer drives (and Undo rewinds): the latest super over when there is
 * one, even a finished one, because it was played after the main match ended.
 */
export const scoringTarget = (record: ScoredMatch): Match => record.superOver ?? record.match;

export const isFinished = (match: Match) => match.phase === 'done' || match.phase === 'review';

/** "1st innings", "2nd innings · Final", "Super over". */
export const inningsLabel = (match: Match, view: Pick<ScoreView, 'inningsNumber'>) => {
  const innings = match.superOverMode ? 'Super over' : view.inningsNumber === 1 ? '1st innings' : '2nd innings';
  return isFinished(match) ? `${innings} · Final` : innings;
};

export const matchStatus = (record: ScoredMatch): MatchStatus => (isFinished(activeMatch(record)) ? 'done' : 'live');

/** A tie (not abandoned) can be settled with a super over, again after a tied super over. */
export const canPlaySuperOver = (record: ScoredMatch) => {
  if (matchStatus(record) !== 'done' || record.match.result?.abandoned) return false;
  return record.match.result?.winner === 'Tie';
};

/** Store a new state of whichever match is being scored. A finished super over settles the main match. */
export const withActiveMatch = (record: ScoredMatch, next: Match): ScoredMatch => {
  const updatedAt = new Date().toISOString();
  if (!next.superOverMode) return { ...record, match: next, updatedAt };
  // An abandoned super over leaves the main match as it was: tied.
  const settles = isFinished(next) && !next.result?.abandoned;
  const match = settles ? applySuperOverToParent(record.match, next) : record.match;
  return { ...record, match, superOver: next, updatedAt };
};

/** "Team A won by 14 runs" with real names; '' while the match is on. */
export const resultLine = (record: ScoredMatch) =>
  matchStatus(record) === 'done' && record.match.result ? withTeamNames(record, fmtResultLine(record.match.result)) : '';

/** "Team A 54/3 (6.0) · Team B 40/5 (4.2)" — innings that have started. */
export const scoreLine = (record: ScoredMatch) => {
  const m = record.match;
  const first = innings1BattingTeam(m);
  const sides = [[first, m.inn1], [otherTeam(first), m.inn2]] as const;
  return sides
    .filter(([, inn], i) => i === 0 || inn.ballLog.length > 0)
    .map(([team, inn]) => `${teamLabel(record, team)} ${inn.runs}/${inn.wickets} (${fmtOvers(inn.balls)})`)
    .join(' · ');
};

export const summarize = (record: ScoredMatch): MatchSummary => ({
  id: record.id,
  userId: record.userId,
  bookingKey: record.booking.key,
  turfName: record.booking.turfName,
  title: `${record.teamNames.Warriors} vs ${record.teamNames.Hustlers}`,
  status: matchStatus(record),
  scoreLine: scoreLine(record),
  resultLine: resultLine(record),
  createdAt: record.createdAt,
  updatedAt: record.updatedAt,
});
