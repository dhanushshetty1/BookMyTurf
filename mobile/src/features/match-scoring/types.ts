import type { Match, PlayerId, TeamName } from './engine/index.ts';

/** The booking a match is played in (copied onto the match so it reads without the network). */
export interface MatchBookingInfo {
  /** Booking group id for multi-slot bookings, otherwise the booking id. */
  key: string;
  turfName: string;
  courtName: string;
  /** ISO start of the first slot / end of the last slot. */
  startsAt: string;
  endsAt: string;
}

/**
 * A match scored on this phone. The engine works with the fixed sides 'Warriors' and
 * 'Hustlers' and player ids; the names the players typed live here and are mapped in.
 */
export interface ScoredMatch {
  /** Format version (see records.ts). */
  version: 1;
  id: string;
  /** The account that scored it, so another login on this phone never sees it. */
  userId: string | null;
  booking: MatchBookingInfo;
  /** 'Warriors' is the first team entered, 'Hustlers' the second. */
  teamNames: Record<TeamName, string>;
  /** Player id → display name. */
  players: Record<PlayerId, string>;
  match: Match;
  /** A super over played after a tie (the latest one when there were several). */
  superOver: Match | null;
  createdAt: string;
  updatedAt: string;
}

export type MatchStatus = 'live' | 'done';

/** Small listing entry kept in one index key, so lists never load every ball of every match. */
export interface MatchSummary {
  id: string;
  userId: string | null;
  bookingKey: string;
  turfName: string;
  /** "Team A vs Team B" */
  title: string;
  status: MatchStatus;
  /** "Team A 54/3 · Team B 40/5" */
  scoreLine: string;
  /** "Team A won by 14 runs", or '' while live. */
  resultLine: string;
  createdAt: string;
  updatedAt: string;
}
