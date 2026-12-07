// The saved-match format on the phone: a version check for what is read back, and how many matches are kept.
import type { MatchSummary, ScoredMatch } from './types';

/** Bump when ScoredMatch changes shape, and convert older records in parseRecord. */
export const RECORD_VERSION = 1;

/** Matches kept on the phone (all accounts). Live matches are never removed. */
export const MAX_SAVED_MATCHES = 30;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';

const isInnings = (v: unknown) =>
  isObject(v) && Array.isArray(v.ballLog) && Array.isArray(v.batting) && Array.isArray(v.bowling) && typeof v.runs === 'number';

const isEngineMatch = (v: unknown) =>
  isObject(v) && isInnings(v.inn1) && isInnings(v.inn2) && isString(v.phase) && Array.isArray(v.warriors) && Array.isArray(v.hustlers);

/** A saved match read back from storage, or null when it is damaged or from an unknown version. */
export function parseRecord(raw: string | null): ScoredMatch | null {
  if (!raw) return null;
  let data: unknown;
  try { data = JSON.parse(raw); } catch { return null; }
  return toRecord(data);
}

/** A match from outside this phone (e.g. the server's live copy), checked the same way. */
export function toRecord(data: unknown): ScoredMatch | null {
  if (!isObject(data) || data.version !== RECORD_VERSION) return null;
  const ok = isString(data.id)
    && isObject(data.teamNames) && isString(data.teamNames.Warriors) && isString(data.teamNames.Hustlers)
    && isObject(data.players) && isObject(data.booking) && isString(data.booking.key)
    && isEngineMatch(data.match) && (data.superOver === null || isEngineMatch(data.superOver))
    && isString(data.createdAt);
  return ok ? (data as unknown as ScoredMatch) : null;
}

const isSummary = (v: unknown): v is MatchSummary =>
  isObject(v) && isString(v.id) && isString(v.title) && isString(v.createdAt) && (v.status === 'live' || v.status === 'done');

/** The match index read back from storage; damaged entries are dropped. */
export function parseIndex(raw: string | null): MatchSummary[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(isSummary) : [];
  } catch {
    return [];
  }
}

/** Finished matches to delete so no more than MAX_SAVED_MATCHES stay: the oldest first, never a live one. */
export function matchesToPrune(index: MatchSummary[], max = MAX_SAVED_MATCHES): string[] {
  const excess = index.length - max;
  if (excess <= 0) return [];
  return index
    .filter((m) => m.status === 'done')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(0, excess)
    .map((m) => m.id);
}
