// Matches live on this phone only: one key per match plus a small index for lists.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { matchesToPrune, parseIndex, parseRecord } from './records';
import { summarize } from './teams';
import type { MatchSummary, ScoredMatch } from './types';

const INDEX_KEY = 'turfarena:matches';
const matchKey = (id: string) => `turfarena:match:${id}`;

let indexCache: MatchSummary[] | null = null;
// Writes run one after another so a slow write never lands after a newer one.
let queue: Promise<unknown> = Promise.resolve();

const enqueue = (work: () => Promise<void>): Promise<void> => {
  const run = queue.then(work);
  queue = run.catch(() => undefined);
  return run;
};

const readIndex = async (): Promise<MatchSummary[]> => {
  if (indexCache) return indexCache;
  try {
    indexCache = parseIndex(await AsyncStorage.getItem(INDEX_KEY));
  } catch {
    indexCache = [];
  }
  return indexCache;
};

/** Saved matches for an account, newest first. */
export async function listMatches(userId: string | null): Promise<MatchSummary[]> {
  const index = await readIndex();
  return index.filter((m) => m.userId === userId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** A saved match, or null when missing, damaged or saved by a newer app version. */
export async function loadMatch(id: string): Promise<ScoredMatch | null> {
  try {
    return parseRecord(await AsyncStorage.getItem(matchKey(id)));
  } catch {
    return null;
  }
}

/** Saves the match and its index entry together; a new match may retire the oldest finished ones. */
export function saveMatch(record: ScoredMatch): Promise<void> {
  return enqueue(async () => {
    const index = await readIndex();
    const isNew = !index.some((m) => m.id === record.id);
    let next = [summarize(record), ...index.filter((m) => m.id !== record.id)];
    const retired = isNew ? matchesToPrune(next) : [];
    if (retired.length) next = next.filter((m) => !retired.includes(m.id));
    await AsyncStorage.multiSet([
      [matchKey(record.id), JSON.stringify(record)],
      [INDEX_KEY, JSON.stringify(next)],
    ]);
    indexCache = next;
    // Best effort: an orphaned old match only wastes space until the next prune.
    if (retired.length) await AsyncStorage.multiRemove(retired.map(matchKey)).catch(() => undefined);
  });
}
