// Matches an account watched in this browser, so they're one click away next time.
import type { LiveSummary, WatchedMatch } from '../../services/liveMatchService';

const keyFor = (userId: string) => `turfarena:watched:${userId}`;
const MAX_WATCHED = 20;

export interface WatchedEntry {
  code: string;
  summary: LiveSummary;
  updatedAt: string;
}

const isEntry = (v: unknown): v is WatchedEntry => {
  const e = v as WatchedEntry | null;
  return !!e && typeof e.code === 'string' && typeof e.updatedAt === 'string' && typeof e.summary?.title === 'string';
};

export const listWatched = (userId: string): WatchedEntry[] => {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(keyFor(userId)) || '[]');
    return Array.isArray(data) ? data.filter(isEntry) : [];
  } catch {
    return [];
  }
};

export const rememberWatched = (userId: string, match: WatchedMatch) => {
  try {
    const entry: WatchedEntry = { code: match.code, summary: match.summary, updatedAt: match.updatedAt };
    const next = [entry, ...listWatched(userId).filter((e) => e.code !== match.code)]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, MAX_WATCHED);
    localStorage.setItem(keyFor(userId), JSON.stringify(next));
  } catch {
    // Private mode or full storage: the list is only a convenience.
  }
};
