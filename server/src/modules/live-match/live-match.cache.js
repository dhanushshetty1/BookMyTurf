// The latest copy of each watched match, kept in memory so viewers checking every few seconds
// never reach the database. An entry is trusted for FRESH_MS: long enough to absorb every
// viewer of a match, short enough that a second server process (with its own cache) only
// lags a few seconds behind uploads it didn't receive. Uploads to this process replace the
// entry at once.

export const FRESH_MS = 3_000;
const MAX_ENTRIES = 2_000;

export const createWatchCache = ({ now = Date.now, freshMs = FRESH_MS, maxEntries = MAX_ENTRIES } = {}) => {
  const entries = new Map();
  return {
    /** The cached match for a code, or undefined when missing or stale. */
    get(code) {
      const entry = entries.get(code);
      if (!entry) return undefined;
      if (now() - entry.cachedAt > freshMs) {
        entries.delete(code);
        return undefined;
      }
      return entry.match;
    },
    set(code, match) {
      entries.delete(code);
      // Oldest first in a Map: drop the oldest when full.
      if (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
      entries.set(code, { match, cachedAt: now() });
    },
    delete(code) {
      entries.delete(code);
    },
    size: () => entries.size,
  };
};

export const watchCache = createWatchCache();
