// One uploader per match on this phone, and what it remembers about each shared match.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiErrorMessage } from '../../../services/api';
import { loadMatch, saveMatch } from '../storage';
import type { ScoredMatch } from '../types';
import { liveMatchApi, type WatchedMatch } from './api';
import { recordFromServer } from './payload';
import { createMatchSyncer, type MatchSyncer, type SyncMeta } from './syncer';

const metaKey = (id: string) => `turfarena:match-live:${id}`;

const isMeta = (v: unknown): v is SyncMeta => {
  const m = v as SyncMeta | null;
  return !!m && typeof m.code === 'string' && Number.isInteger(m.version) && typeof m.syncedRev === 'string';
};

const loadMeta = async (id: string): Promise<SyncMeta | null> => {
  try {
    const raw = await AsyncStorage.getItem(metaKey(id));
    const data: unknown = raw ? JSON.parse(raw) : null;
    return isMeta(data) ? data : null;
  } catch {
    return null;
  }
};

const saveMeta = (id: string, meta: SyncMeta) => AsyncStorage.setItem(metaKey(id), JSON.stringify(meta));

const syncers = new Map<string, MatchSyncer>();

/** The uploader for a match (created on first use, kept for the app's life). */
export function syncerFor(id: string): MatchSyncer {
  let syncer = syncers.get(id);
  if (!syncer) {
    syncer = createMatchSyncer(id, {
      share: liveMatchApi.share,
      sync: liveMatchApi.sync,
      loadMeta,
      saveMeta,
      statusOf: (error) => (error as { response?: { status?: number } })?.response?.status,
      messageOf: (error) => apiErrorMessage(error, 'This match could not be shared live.'),
    });
    syncers.set(id, syncer);
  }
  return syncer;
}

/**
 * Keeps scoring a match on this phone from the server's copy (the scorer's other phone died,
 * or scored since). Saves it here and makes this phone the one that uploads.
 */
export async function adoptServerCopy(record: ScoredMatch, meta: SyncMeta): Promise<void> {
  await saveMatch(record);
  await saveMeta(record.id, meta);
  syncerFor(record.id).reset(meta);
}

/**
 * The scorer, on any of their phones, carries on from the server's copy of a match they
 * share. Returns the match id to open the scoring screen with. When this phone already
 * holds a newer copy (balls not uploaded yet), that copy is kept unless `replaceNewer`.
 */
export async function continueFromServer(match: WatchedMatch, userId: string | null, { replaceNewer = false } = {}): Promise<string> {
  const record = match.isScorer ? recordFromServer(match.state, userId) : null;
  if (!record) throw new Error('This match can only be continued by the person scoring it, on the latest app.');
  if (!replaceNewer) {
    const local = await loadMatch(record.id);
    if (local && local.userId === userId && local.updatedAt >= record.updatedAt) return record.id;
  }
  // The server reorders the copy's keys, so its rev can't be rebuilt here: the next upload
  // simply re-sends this copy (same content, one extra version).
  await adoptServerCopy(record, { code: match.code, version: match.version, syncedRev: '' });
  return record.id;
}

/** Replaces this phone's copy with the newest one on the server (another phone scored since). */
export async function continueFromCode(code: string, userId: string | null): Promise<string> {
  const reply = await liveMatchApi.watch(code);
  if (!reply.changed) throw new Error('Could not load the match. Please try again.');
  return continueFromServer(reply.match, userId, { replaceNewer: true });
}
