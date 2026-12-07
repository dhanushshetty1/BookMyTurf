// Live cricket matches. The scorer's phone is the source of truth and uploads the whole match
// after each change; anyone logged in with the match's code can watch it. Only the scorer can
// change it: every write checks the account, and must name the version it builds on, so an
// old upload (or a second phone) can never overwrite a newer score.
import { httpError } from '../../core/utils/http-error.js';
import { createMemoryStore } from '../../core/middlewares/rate-limit.middleware.js';
import * as repo from './live-match.repo.js';
import { watchCache } from './live-match.cache.js';
import { newWatchCode, normalizeWatchCode } from './live-match.code.js';

const MINUTE = 60_000;
/** Scoring opens this long before the first booked slot (as in the app). */
export const OPENS_BEFORE_MS = 30 * MINUTE;
/** A match can still be shared this long after the last slot, for phones that were offline at the turf. */
export const SHARE_CLOSES_AFTER_MS = 24 * 60 * MINUTE;
/** Matches one account can share per booking (several games in one booking are normal). */
export const MAX_MATCHES_PER_BOOKING = 20;
/** Wrong codes allowed per account in MISS_WINDOW_MS before code lookups pause. */
export const MAX_CODE_MISSES = 20;
const MISS_WINDOW_MS = 15 * MINUTE;
const CODE_ATTEMPTS = 5;
const MINE_LIMIT = 20;

const missStore = createMemoryStore();
// Drop expired wrong-code counters every minute so idle accounts don't stay in memory.
setInterval(() => missStore.sweep(), MINUTE).unref();
const missKey = (userId) => `watch-miss:${userId}`;

const conflict = (version) => Object.assign(
  httpError(409, 'This match was updated from another phone.'),
  { publicCode: 'VERSION_CONFLICT', details: { version } },
);

/** The stored copy never carries the scorer's account id; the phone sets it again on load. */
const storedState = (state) => ({ ...state, userId: null });

/** The copy must be the match it is stored under (a phone continuing it opens it by this id). */
const assertSameMatch = (clientId, state) => {
  if (state.id !== clientId) throw httpError(400, 'The match data does not belong to this match.');
};

const statusOf = (summary) => (summary.status === 'done' ? 'DONE' : 'LIVE');

const assertCanShare = async (userId, bookingKey, now) => {
  const bookings = await repo.findCricketBookingSlots(userId, bookingKey);
  if (!bookings.length) throw httpError(404, 'No confirmed cricket booking of yours matches this match.');
  const start = Math.min(...bookings.map((b) => b.slot.startTimeUTC.getTime()));
  const end = Math.max(...bookings.map((b) => b.slot.endTimeUTC.getTime()));
  if (now < start - OPENS_BEFORE_MS) throw httpError(400, 'Live scores can be shared from 30 minutes before your game.');
  if (now > end + SHARE_CLOSES_AFTER_MS) throw httpError(400, 'This game ended too long ago to share it live.');
};

/**
 * Shares a match the phone just started (or started offline and is uploading now).
 * Safe to repeat: the same match returns its existing code and version.
 */
export const shareMatch = async (userId, { clientId, bookingKey, rev, state, summary }, now = Date.now()) => {
  assertSameMatch(clientId, state);
  const existing = await repo.findOwn(userId, clientId);
  if (existing) return { code: existing.code, version: existing.version, rev: existing.rev };

  await assertCanShare(userId, bookingKey, now);
  if (await repo.countForBooking(userId, bookingKey) >= MAX_MATCHES_PER_BOOKING) {
    throw httpError(400, 'This booking already has the most live matches allowed.');
  }

  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt += 1) {
    try {
      const created = await repo.create({
        clientId, bookingKey, rev, scorerId: userId, code: newWatchCode(),
        state: storedState(state), summary, status: statusOf(summary),
      });
      return { code: created.code, version: created.version, rev: created.rev };
    } catch (error) {
      if (error?.code !== 'P2002') throw error;
      // The same match shared twice at once: the other request won, return its result.
      const raced = await repo.findOwn(userId, clientId);
      if (raced) return { code: raced.code, version: raced.version, rev: raced.rev };
      // Otherwise the random code was taken: try another.
    }
  }
  throw httpError(503, 'Could not create a match code. Please try again.');
};

/** Stores the scorer's newest copy if it builds on the stored version. Returns the new version. */
export const syncMatch = async (userId, clientId, { baseVersion, rev, state, summary }) => {
  assertSameMatch(clientId, state);
  // Two tries: a concurrent upload can change the version between the read and the write.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const current = await repo.findOwn(userId, clientId);
    if (!current) throw httpError(404, 'This match has not been shared yet.');
    // A retry of an upload that already landed (its reply was lost): nothing to do.
    if (current.rev === rev) return { version: current.version };
    if (current.version !== baseVersion) throw conflict(current.version);

    const applied = await repo.updateIfVersion(userId, clientId, baseVersion, {
      rev, state: storedState(state), summary, status: statusOf(summary),
    });
    if (applied) {
      watchCache.delete(current.code);
      return { version: baseVersion + 1 };
    }
  }
  const latest = await repo.findOwn(userId, clientId);
  throw conflict(latest?.version ?? baseVersion);
};

const toWatchView = (row) => ({
  clientId: row.clientId, code: row.code, scorerId: row.scorerId,
  status: row.status === 'DONE' ? 'done' : 'live', version: row.version,
  updatedAt: row.updatedAt.toISOString(), summary: row.summary, state: row.state,
});

/**
 * The match behind a code for a logged-in viewer. With `since` equal to the current version
 * the reply is just "unchanged", so most checks send almost nothing. Wrong codes are counted
 * per account so codes can't be guessed.
 */
export const watchMatch = async (userId, rawCode, since) => {
  const code = normalizeWatchCode(rawCode);
  if (missStore.count(missKey(userId)) >= MAX_CODE_MISSES) {
    throw httpError(429, 'Too many wrong codes. Please wait a few minutes and try again.');
  }

  let match = code ? watchCache.get(code) : undefined;
  if (!match && code) {
    const row = await repo.findByCode(code);
    if (row) {
      match = toWatchView(row);
      watchCache.set(code, match);
    }
  }
  if (!match) {
    missStore.hit(missKey(userId), MISS_WINDOW_MS);
    throw httpError(404, 'No match has this code. Check it and try again.');
  }

  const { scorerId, clientId, state, summary, ...head } = match;
  const isScorer = scorerId === userId;
  if (since === match.version) return { changed: false, version: match.version, status: match.status };
  return {
    changed: true,
    match: {
      ...head, isScorer, summary, state,
      // The phone's own id for the match, only for its scorer (to continue scoring elsewhere).
      ...(isScorer ? { clientId } : {}),
    },
  };
};

/** The scorer's recent shared matches, newest first. */
export const listMyMatches = async (userId) => {
  const rows = await repo.listOwn(userId, MINE_LIMIT);
  return rows.map((row) => ({
    clientId: row.clientId, code: row.code, status: row.status === 'DONE' ? 'done' : 'live',
    version: row.version, summary: row.summary, updatedAt: row.updatedAt.toISOString(),
  }));
};
