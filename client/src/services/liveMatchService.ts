import api from './api';

/** Listing fields the scorer's phone sends with each upload. */
export interface LiveSummary {
  title: string;
  turfName: string;
  status: 'live' | 'done';
  scoreLine: string;
  resultLine: string;
}

export interface WatchedMatch {
  code: string;
  status: 'live' | 'done';
  version: number;
  updatedAt: string;
  isScorer: boolean;
  summary: LiveSummary;
  /** The scored match; checked with toRecord before use. */
  state: unknown;
}

export type WatchReply =
  | { changed: false; version: number; status: 'live' | 'done' }
  | { changed: true; match: WatchedMatch };

export const liveMatchService = {
  /** The match behind a code; with `since`, just "unchanged" when nothing new happened. */
  watch: async (code: string, since?: number): Promise<WatchReply> =>
    (await api.get(`/live-matches/watch/${encodeURIComponent(code)}`, { params: since ? { since } : undefined })).data,
};

/** What someone typed ("k7m 4qx") as a code, or null when it can't be one (same rules as the server). */
export const normalizeCode = (input: string): string | null => {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return /^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{6}$/.test(code) ? code : null;
};
