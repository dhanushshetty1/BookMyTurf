// Uploads a match being scored so others can watch it. The phone stays the source of truth:
// every ball is saved here first, and this only sends the newest copy when it can.
//
// - Changes are gathered for DEBOUNCE_MS, then the whole match goes up in one request.
// - One request at a time; whatever changed meanwhile goes up next.
// - Offline or server trouble: retry later, waiting longer each time (up to MAX_RETRY_MS).
// - Each upload names the server version it builds on. A 409 means another phone (the same
//   account) took over scoring: this phone stops uploading and says so.
import type { ScoredMatch } from '../types';
import { uploadOf, type MatchUpload } from './payload';

export type LiveStatus =
  | 'off' //         not shared (an older match opened again)
  | 'sharing' //     first upload under way
  | 'synced' //      viewers see the latest ball
  | 'pending' //     a newer copy is waiting to go up
  | 'offline' //     the last upload failed; retrying
  | 'conflict' //    another phone scored this match since
  | 'unavailable'; // the server won't take it (e.g. booking cancelled); see message

export interface LiveState {
  status: LiveStatus;
  /** The watch code, once shared. */
  code: string | null;
  message: string;
}

/** What this phone remembers about a shared match. */
export interface SyncMeta {
  code: string;
  /** The server version the next upload builds on. */
  version: number;
  /** The upload (its rev) that version holds. */
  syncedRev: string;
}

export interface SyncDeps {
  share: (body: MatchUpload & { clientId: string; bookingKey: string }) => Promise<{ code: string; version: number; rev: string }>;
  sync: (clientId: string, body: MatchUpload & { baseVersion: number }) => Promise<{ version: number }>;
  loadMeta: (id: string) => Promise<SyncMeta | null>;
  saveMeta: (id: string, meta: SyncMeta) => Promise<void>;
  /** The HTTP status of a failed request, if the server answered. */
  statusOf: (error: unknown) => number | undefined;
  messageOf: (error: unknown) => string;
  wait?: (fn: () => void, ms: number) => () => void;
}

export const DEBOUNCE_MS = 1500;
export const FIRST_RETRY_MS = 2000;
export const MAX_RETRY_MS = 30_000;

const defaultWait = (fn: () => void, ms: number) => {
  const timer = setTimeout(fn, ms);
  return () => clearTimeout(timer);
};

export function createMatchSyncer(id: string, deps: SyncDeps) {
  const wait = deps.wait ?? defaultWait;
  let state: LiveState = { status: 'off', code: null, message: '' };
  let meta: SyncMeta | null | undefined; // undefined: not read yet
  let latest: ScoredMatch | null = null;
  let mayShare = false;
  let inFlight = false;
  let cancelTimer: (() => void) | null = null;
  let retryMs = 0;
  const listeners = new Set<(s: LiveState) => void>();

  const set = (next: Partial<LiveState>) => {
    state = { ...state, ...next };
    listeners.forEach((listener) => listener(state));
  };

  const schedule = (ms: number) => {
    if (cancelTimer) return; // already due; that run takes the newest copy
    cancelTimer = wait(() => { cancelTimer = null; void run(); }, ms);
  };

  const stopped = () => state.status === 'conflict' || state.status === 'unavailable';

  const run = async () => {
    if (inFlight || !latest || stopped()) return;
    inFlight = true;
    const record = latest;
    try {
      if (meta === undefined) meta = await deps.loadMeta(id);
      if (!meta && !mayShare) { set({ status: 'off' }); return; }
      const body = uploadOf(record);
      if (meta?.syncedRev === body.rev) { set({ status: 'synced', code: meta.code }); return; }

      if (!meta) {
        set({ status: 'sharing' });
        const shared = await deps.share({ ...body, clientId: record.id, bookingKey: record.booking.key });
        meta = { code: shared.code, version: shared.version, syncedRev: shared.rev };
        await deps.saveMeta(id, meta);
        set({ code: meta.code });
      }
      if (meta.syncedRev !== body.rev) {
        const { version } = await deps.sync(record.id, { ...body, baseVersion: meta.version });
        meta = { ...meta, version, syncedRev: body.rev };
        await deps.saveMeta(id, meta);
      }
      retryMs = 0;
      set({ status: latest === record ? 'synced' : 'pending', message: '' });
    } catch (error) {
      const status = deps.statusOf(error);
      if (status === 409) {
        set({ status: 'conflict', message: 'This match was scored on another phone since. Load the latest score to carry on here.' });
      } else if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
        set({ status: 'unavailable', message: deps.messageOf(error) });
      } else {
        retryMs = retryMs ? Math.min(retryMs * 2, MAX_RETRY_MS) : FIRST_RETRY_MS;
        set({ status: 'offline', message: 'No connection. Viewers will catch up when this phone is back online.' });
        schedule(retryMs);
      }
    } finally {
      inFlight = false;
      if (latest !== record && !stopped()) schedule(retryMs || DEBOUNCE_MS);
    }
  };

  return {
    /**
     * The newest copy of the match, after it was saved on the phone. `share`: upload it even
     * if it was never shared (a match being scored); otherwise only keep a shared one current.
     */
    push(record: ScoredMatch, { share = true }: { share?: boolean } = {}) {
      latest = record;
      if (share) mayShare = true;
      if (state.status === 'synced') set({ status: 'pending' });
      schedule(DEBOUNCE_MS);
    },
    /** Starts over from what this phone now holds (after loading the server's copy). */
    reset(next: SyncMeta) {
      meta = next;
      latest = null;
      retryMs = 0;
      set({ status: 'synced', code: next.code, message: '' });
    },
    getState: () => state,
    subscribe(listener: (s: LiveState) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export type MatchSyncer = ReturnType<typeof createMatchSyncer>;
