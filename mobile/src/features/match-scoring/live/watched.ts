// Matches this account watched on this phone, so they're one tap away next time.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { WatchedMatch } from './api';
import type { LiveSummary } from './payload';

const MAX_WATCHED = 20;
const keyFor = (userId: string | null) => `turfarena:watched:${userId ?? 'guest'}`;

export interface WatchedEntry {
  code: string;
  summary: LiveSummary;
  updatedAt: string;
}

const isEntry = (v: unknown): v is WatchedEntry => {
  const e = v as WatchedEntry | null;
  return !!e && typeof e.code === 'string' && typeof e.updatedAt === 'string' && typeof e.summary?.title === 'string';
};

// Writes in order, so two quick updates never undo each other.
let queue: Promise<unknown> = Promise.resolve();

/** Watched matches, most recently updated first. */
export async function listWatched(userId: string | null): Promise<WatchedEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(keyFor(userId));
    const data: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(data) ? data.filter(isEntry) : [];
  } catch {
    return [];
  }
}

/** Adds or refreshes a watched match (the oldest drop off past MAX_WATCHED). */
export function rememberWatched(userId: string | null, match: WatchedMatch): Promise<void> {
  const run = queue.then(async () => {
    const entry: WatchedEntry = { code: match.code, summary: match.summary, updatedAt: match.updatedAt };
    const others = (await listWatched(userId)).filter((e) => e.code !== match.code);
    const next = [entry, ...others].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, MAX_WATCHED);
    await AsyncStorage.setItem(keyFor(userId), JSON.stringify(next));
  });
  queue = run.catch(() => undefined);
  return run.catch(() => undefined);
}
