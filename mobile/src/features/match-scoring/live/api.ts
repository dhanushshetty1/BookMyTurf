// The server's live match endpoints (see server/src/modules/live-match).
import api from '../../../services/api';
import type { LiveSummary, MatchUpload } from './payload';

/** A match as a viewer (or its scorer, on another phone) sees it. */
export interface WatchedMatch {
  code: string;
  status: 'live' | 'done';
  version: number;
  updatedAt: string;
  isScorer: boolean;
  /** The match's id on the scorer's phone; only sent to its scorer. */
  clientId?: string;
  summary: LiveSummary;
  /** The scored match; check it with recordFromServer before use. */
  state: unknown;
}

export type WatchReply =
  | { changed: false; version: number; status: 'live' | 'done' }
  | { changed: true; match: WatchedMatch };

export interface MySharedMatch {
  clientId: string;
  code: string;
  status: 'live' | 'done';
  version: number;
  summary: LiveSummary;
  updatedAt: string;
}

export const liveMatchApi = {
  /** Shares a match (safe to repeat): its watch code and the server's version. */
  share: async (body: MatchUpload & { clientId: string; bookingKey: string }) =>
    (await api.post('/live-matches', body)).data as { code: string; version: number; rev: string },
  /** Uploads the newest copy built on `baseVersion`; a 409 means another phone changed it. */
  sync: async (clientId: string, body: MatchUpload & { baseVersion: number }) =>
    (await api.put(`/live-matches/${encodeURIComponent(clientId)}`, body)).data as { version: number },
  /** The match behind a code; with `since`, just "unchanged" when nothing new happened. */
  watch: async (code: string, since?: number) =>
    (await api.get(`/live-matches/watch/${encodeURIComponent(code)}`, { params: since ? { since } : undefined })).data as WatchReply,
  /** This account's recently shared matches. */
  mine: async () => ((await api.get('/live-matches/mine')).data as { matches: MySharedMatch[] }).matches,
};

/** What someone typed ("k7m 4qx") as a code, or null when it can't be one (same rules as the server). */
export const normalizeCode = (input: string): string | null => {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/.test(code) ? code : null;
};
