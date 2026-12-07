// What the scorer's phone uploads, and how a server copy becomes a match on this phone.
import type { Match } from '../engine/index.ts';
import { toRecord } from '../records';
import { summarize } from '../teams';
import type { MatchSummary, ScoredMatch } from '../types';

/** Listing fields sent with each upload (the server never reads the cricket itself). */
export interface LiveSummary {
  title: string;
  turfName: string;
  status: 'live' | 'done';
  scoreLine: string;
  resultLine: string;
}

export interface MatchUpload {
  /** Names this content (time + fingerprint), so a retried upload is recognised and a new one never is. */
  rev: string;
  state: ScoredMatch;
  summary: LiveSummary;
}

/** The same match without its undo snapshots (each is a whole copy of the match). */
export const withoutUndo = (match: Match): Match => ({
  ...match,
  overBalls: (match.overBalls || []).map(({ _snap: _ignored, ...ball }) => ball),
});

export const liveSummary = (record: ScoredMatch): LiveSummary => {
  const { title, turfName, status, scoreLine, resultLine } = summarize(record);
  return { title, turfName, status, scoreLine, resultLine };
};

/** FNV-1a: a quick fingerprint of the content (not for security, only to tell copies apart). */
const fingerprint = (text: string) => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
};

export const uploadOf = (record: ScoredMatch): MatchUpload => {
  const state: ScoredMatch = {
    ...record,
    userId: null,
    match: withoutUndo(record.match),
    superOver: record.superOver ? withoutUndo(record.superOver) : null,
  };
  // Two changes can share a millisecond; their content never matches.
  return { rev: `${record.updatedAt}~${fingerprint(JSON.stringify(state))}`, state, summary: liveSummary(record) };
};

/** A server copy as a match this account can keep scoring here, or null when it can't be read. */
export const recordFromServer = (state: unknown, userId: string | null): ScoredMatch | null => {
  const record = toRecord(state);
  return record ? { ...record, userId } : null;
};

/** A row for the match lists (the same rows as matches saved on the phone). */
export const summaryRow = (id: string, summary: LiveSummary, at: string): MatchSummary => ({
  id,
  userId: null,
  bookingKey: '',
  turfName: summary.turfName,
  title: summary.title,
  status: summary.status,
  scoreLine: summary.scoreLine,
  resultLine: summary.resultLine,
  createdAt: at,
  updatedAt: at,
});
