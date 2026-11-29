// Turns the setup form (typed names) into a match the engine can score.
import { createMatch, otherTeam, type PlayerId, type TeamName } from './engine/index.ts';
import { MAX_PLAYERS, MIN_PLAYERS, PLAYER_NAME_MAX, TEAM_NAME_MAX } from './teams';
import { RECORD_VERSION } from './records';
import type { MatchBookingInfo, ScoredMatch } from './types';

export const MAX_OVERS = 50;

/** A new id that sorts by time and never repeats on this phone. */
export const newMatchId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
export const DEFAULT_OVERS = 6;

export interface TeamInput {
  name: string;
  players: string[];
}

export interface MatchSetupInput {
  /** Batting/bowling sides as the engine knows them: Warriors = first team, Hustlers = second. */
  teams: Record<TeamName, TeamInput>;
  /** Optional player who plays for both sides (odd numbers). */
  sharedPlayer: string;
  overs: number;
  maxOversPerBowler: number;
  tossWinner: TeamName | null;
  tossChoice: 'Bat' | 'Bowl' | null;
}

/** A fair per-bowler limit: a fifth of the innings, at least 1 (T20 → 4, 6 overs → 2). */
export const defaultBowlerLimit = (overs: number) => Math.max(1, Math.ceil(overs / 5));

export const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim();

const sameName = (a: string, b: string) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

/** Problems with a player name about to be added, or null when it is fine. */
export function playerNameProblem(name: string, taken: string[]): string | null {
  const clean = cleanName(name);
  if (!clean) return 'Type a name first.';
  if (clean.length > PLAYER_NAME_MAX) return `Keep names under ${PLAYER_NAME_MAX} characters.`;
  if (taken.some((t) => sameName(t, clean))) return `${clean} is already in the match.`;
  return null;
}

/** The first problem that stops the match from starting, or null when ready. */
export function setupProblem(input: MatchSetupInput): string | null {
  const a = cleanName(input.teams.Warriors.name);
  const b = cleanName(input.teams.Hustlers.name);
  if (!a || !b) return 'Give both teams a name.';
  if (a.length > TEAM_NAME_MAX || b.length > TEAM_NAME_MAX) return `Keep team names under ${TEAM_NAME_MAX} characters.`;
  if (sameName(a, b)) return 'The two teams need different names.';

  const shared = cleanName(input.sharedPlayer) ? 1 : 0;
  for (const side of ['Warriors', 'Hustlers'] as const) {
    const count = input.teams[side].players.length + shared;
    const name = cleanName(input.teams[side].name);
    if (count < MIN_PLAYERS) return `${name} needs at least ${MIN_PLAYERS} players.`;
    if (count > MAX_PLAYERS) return `${name} can have at most ${MAX_PLAYERS} players.`;
  }

  const all = [...input.teams.Warriors.players, ...input.teams.Hustlers.players, ...(shared ? [input.sharedPlayer] : [])];
  const duplicate = all.find((n, i) => all.findIndex((m) => sameName(m, n)) !== i);
  if (duplicate) return `${cleanName(duplicate)} is entered twice. Give each player a different name.`;

  if (!Number.isInteger(input.overs) || input.overs < 1 || input.overs > MAX_OVERS) return `Overs must be between 1 and ${MAX_OVERS}.`;
  if (input.maxOversPerBowler < 1 || input.maxOversPerBowler > input.overs) return 'Overs per bowler must be between 1 and the innings length.';
  if (!input.tossWinner) return 'Who won the toss?';
  if (!input.tossChoice) return 'Did the toss winner choose to bat or bowl?';
  return null;
}

/** Builds the stored match. Call setupProblem() first. */
export function buildScoredMatch(
  input: MatchSetupInput,
  booking: MatchBookingInfo,
  userId: string | null,
  matchNo: number,
): ScoredMatch {
  const players: Record<PlayerId, string> = {};
  const add = (prefix: string, names: string[]) => names.map((name, i) => {
    const pid = `${prefix}${i + 1}`;
    players[pid] = cleanName(name);
    return pid;
  });
  const warriors = add('w', input.teams.Warriors.players);
  const hustlers = add('h', input.teams.Hustlers.players);
  const shared = cleanName(input.sharedPlayer) ? add('s', [input.sharedPlayer])[0] : null;

  const tossWinner = input.tossWinner as TeamName;
  const battingTeam = input.tossChoice === 'Bat' ? tossWinner : otherTeam(tossWinner);
  const now = new Date().toISOString();

  return {
    version: RECORD_VERSION,
    id: newMatchId(),
    userId,
    booking,
    teamNames: { Warriors: cleanName(input.teams.Warriors.name), Hustlers: cleanName(input.teams.Hustlers.name) },
    players,
    match: createMatch({
      warriors, hustlers, commonPlayer: shared, battingTeam,
      totalOvers: input.overs, maxOvBowler: input.maxOversPerBowler,
      tossWinner, tossChoice: input.tossChoice, matchNo, date: now,
    }),
    superOver: null,
    createdAt: now,
    updatedAt: now,
  };
}
