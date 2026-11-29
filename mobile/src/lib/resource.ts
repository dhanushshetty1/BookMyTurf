// A cached remote resource (turf list, my bookings, one turf): shows the last data straight
// away, from memory or the phone, and refreshes quietly in the background.
//
// - One request at a time: callers asking together share the same fetch.
// - A failed refresh keeps the data on screen; the error shows only when there is nothing yet.
// - Pure TypeScript with injected storage, so it is tested in node.

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export interface ResourceState<T> {
  data: T | undefined;
  /** When `data` was fetched (ms), or undefined for none. */
  fetchedAt: number | undefined;
  /** A fetch is running. */
  loading: boolean;
  /** The last fetch failed and there is no data to show. */
  error: unknown;
}

export interface Resource<T> {
  getState(): ResourceState<T>;
  subscribe(listener: () => void): () => void;
  /** Fetch now (shared with a fetch already running). Never rejects. */
  refresh(): Promise<void>;
  /** Fetch when there is no data or it is older than `maxAgeMs`. */
  ensureFresh(): Promise<void>;
  /** Forget the data, in memory and on the phone (e.g. on logout). */
  clear(): Promise<void>;
  /**
   * Change the data in place (e.g. merge a partial refresh). Does nothing while there is no
   * data; keeps `fetchedAt`, so a full refresh still happens when it is due.
   */
  mutate(update: (data: T) => T): void;
}

interface Options {
  storage?: KeyValueStorage | null;
  /** Data older than this is refreshed by `ensureFresh` (default 30 s). */
  maxAgeMs?: number;
  now?: () => number;
}

const STORAGE_VERSION = 1;

export function createResource<T>(key: string, fetcher: () => Promise<T>, { storage = null, maxAgeMs = 30_000, now = Date.now }: Options = {}): Resource<T> {
  let state: ResourceState<T> = { data: undefined, fetchedAt: undefined, loading: false, error: undefined };
  const listeners = new Set<() => void>();
  let inFlight: Promise<void> | null = null;
  let hydrated: Promise<void> | null = null;
  let generation = 0; // bumped by clear(): results of older fetches are dropped

  const set = (next: Partial<ResourceState<T>>) => {
    state = { ...state, ...next };
    listeners.forEach((notify) => notify());
  };

  // Last data saved on the phone, read once.
  const hydrate = () => (hydrated ??= (async () => {
    if (!storage) return;
    try {
      const raw = await storage.getItem(key);
      const saved = raw ? JSON.parse(raw) : null;
      if (saved?.v === STORAGE_VERSION && state.data === undefined) set({ data: saved.data as T, fetchedAt: saved.at });
    } catch { /* unreadable: fetch fresh */ }
  })());

  const refresh = () => (inFlight ??= (async () => {
    const run = generation;
    set({ loading: true });
    await hydrate();
    try {
      const data = await fetcher();
      if (run !== generation) return;
      const at = now();
      set({ data, fetchedAt: at, error: undefined });
      storage?.setItem(key, JSON.stringify({ v: STORAGE_VERSION, at, data })).catch(() => undefined);
    } catch (error) {
      if (run !== generation) return;
      // Keep showing what we have; only report when there is nothing to show.
      set({ error: state.data === undefined ? error : undefined });
    } finally {
      if (run === generation) set({ loading: false });
      inFlight = null;
    }
  })());

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    refresh,
    async ensureFresh() {
      await hydrate();
      if (state.fetchedAt === undefined || now() - state.fetchedAt > maxAgeMs) await refresh();
    },
    mutate(update) {
      if (state.data === undefined) return;
      const data = update(state.data);
      if (data === state.data) return;
      set({ data });
      if (storage && state.fetchedAt !== undefined) storage.setItem(key, JSON.stringify({ v: STORAGE_VERSION, at: state.fetchedAt, data })).catch(() => undefined);
    },
    async clear() {
      generation += 1;
      inFlight = null;
      set({ data: undefined, fetchedAt: undefined, loading: false, error: undefined });
      await storage?.removeItem(key).catch(() => undefined);
    },
  };
}
