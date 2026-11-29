/**
 * Where each of today's games stands right now, for the owner's Today view.
 * Same rules on the website and the mobile app (client/ and mobile/ src/utils/liveGames.ts).
 */

/** The fields of a game this needs; the owner overview's schedule entries have them. */
export interface TimedGame {
  startTimeUTC: string;
  endTimeUTC: string;
}

/** Games starting within this many minutes are "starting soon". */
export const SOON_MINUTES = 60;

const MINUTE = 60_000;

export type GameState = 'live' | 'soon' | 'later' | 'done';

export const gameState = (game: TimedGame, now: number): GameState => {
  const start = Date.parse(game.startTimeUTC);
  const end = Date.parse(game.endTimeUTC);
  if (end <= now) return 'done';
  if (start <= now) return 'live';
  return start - now <= SOON_MINUTES * MINUTE ? 'soon' : 'later';
};

/** Today's games split by state, each list in start order (the input order is kept). */
export const splitGames = <G extends TimedGame>(games: G[], now: number): Record<GameState, G[]> => {
  const groups: Record<GameState, G[]> = { live: [], soon: [], later: [], done: [] };
  for (const game of games) groups[gameState(game, now)].push(game);
  return groups;
};

/** How far through a live game is, 0 to 1. */
export const gameProgress = (game: TimedGame, now: number) => {
  const start = Date.parse(game.startTimeUTC);
  const length = Date.parse(game.endTimeUTC) - start;
  if (length <= 0) return 1;
  return Math.min(1, Math.max(0, (now - start) / length));
};

/** "45 min", "1 hr", "1 hr 20 min" (rounded up to the minute, never below 1 min). */
export const formatMinutes = (ms: number) => {
  const minutes = Math.max(1, Math.ceil(ms / MINUTE));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${minutes} min`;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
};

/** "20 min left" for a live game, "in 15 min" for one still to come. */
export const timeToGo = (game: TimedGame, now: number) => {
  const start = Date.parse(game.startTimeUTC);
  return start > now ? `in ${formatMinutes(start - now)}` : `${formatMinutes(Date.parse(game.endTimeUTC) - now)} left`;
};

/** Today's game with this entry code (players show it at the gate), or undefined. Case and spaces are ignored. */
export const findByCode = <G extends { bookingCode?: string | null }>(games: G[], code: string): G | undefined => {
  const wanted = code.replace(/\s+/g, '').toUpperCase();
  if (!wanted) return undefined;
  return games.find((game) => String(game.bookingCode || '').replace(/\s+/g, '').toUpperCase() === wanted);
};
