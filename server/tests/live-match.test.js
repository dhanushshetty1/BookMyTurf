import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test } from 'node:test';
import { createWatchCache } from '../src/modules/live-match/live-match.cache.js';
import { CODE_ALPHABET, newWatchCode, normalizeWatchCode } from '../src/modules/live-match/live-match.code.js';
import { shareMatchSchema, syncMatchSchema } from '../src/modules/live-match/live-match.validation.js';
import { createMemoryStore } from '../src/core/middlewares/rate-limit.middleware.js';

// ── Without a database ───────────────────────────────────────────────────────

test('watch codes: six unambiguous characters; typed codes are tidied or refused', () => {
  for (let i = 0; i < 200; i += 1) {
    const code = newWatchCode();
    assert.match(code, /^[A-Z2-9]{6}$/);
    assert.ok([...code].every((c) => CODE_ALPHABET.includes(c)));
    assert.equal(normalizeWatchCode(code), code);
  }
  assert.equal(normalizeWatchCode(' k7m-4qx '), 'K7M4QX');
  assert.equal(normalizeWatchCode('k7m 4qx'), 'K7M4QX');
  assert.equal(normalizeWatchCode('K7M4Q0'), null, 'zero is never used');
  assert.equal(normalizeWatchCode('K7M4Q'), null);
  assert.equal(normalizeWatchCode(undefined), null);
});

test('watch cache: fresh for a few seconds, oldest dropped when full', () => {
  let t = 0;
  const cache = createWatchCache({ now: () => t, freshMs: 3000, maxEntries: 2 });
  cache.set('A', { v: 1 });
  t = 3000;
  assert.deepEqual(cache.get('A'), { v: 1 });
  t = 3001;
  assert.equal(cache.get('A'), undefined, 'stale entries are not served');
  cache.set('A', { v: 1 });
  cache.set('B', { v: 2 });
  cache.set('C', { v: 3 });
  assert.equal(cache.get('A'), undefined);
  assert.deepEqual(cache.get('C'), { v: 3 });
  assert.equal(cache.size(), 2);
});

test('memory store count reads a window without counting', () => {
  let t = 0;
  const store = createMemoryStore({ now: () => t });
  assert.equal(store.count('k'), 0);
  store.hit('k', 1000);
  store.hit('k', 1000);
  assert.equal(store.count('k'), 2);
  assert.equal(store.count('k'), 2);
  t = 1000;
  assert.equal(store.count('k'), 0, 'an expired window counts as zero');
});

const sampleState = (id = 'abc123') => ({ version: 1, id, userId: 'someone', match: { phase: 'play' }, teamNames: {} });
const sampleSummary = (status = 'live') => ({ title: 'A vs B', turfName: 'Turf', status, scoreLine: 'A 10/1 (2.0)', resultLine: '' });

test('validation: frame of the match is checked, unknown fields refused', () => {
  const ok = shareMatchSchema.safeParse({ body: { clientId: 'abc123', bookingKey: crypto.randomUUID(), rev: 'r1', state: sampleState(), summary: sampleSummary() } });
  assert.equal(ok.success, true);
  const badState = shareMatchSchema.safeParse({ body: { clientId: 'abc123', bookingKey: crypto.randomUUID(), rev: 'r1', state: { version: 2, id: 'x', match: {} }, summary: sampleSummary() } });
  assert.equal(badState.success, false);
  const extra = syncMatchSchema.safeParse({ params: { clientId: 'abc123' }, body: { baseVersion: 1, rev: 'r', state: sampleState(), summary: sampleSummary(), scorerId: 'x' } });
  assert.equal(extra.success, false);
  const badId = syncMatchSchema.safeParse({ params: { clientId: '../x' }, body: { baseVersion: 1, rev: 'r', state: sampleState(), summary: sampleSummary() } });
  assert.equal(badId.success, false);
});

// ── With a database (set TEST_DATABASE_URL) ──────────────────────────────────

const dbTest = (name, fn) => test(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests',
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const loadDb = async () => {
  const [{ default: prisma }, service] = await Promise.all([
    import('../src/core/config/db.js'),
    import('../src/modules/live-match/live-match.service.js'),
  ]);
  return { prisma, service };
};

const createdTurfIds = new Set();
const createdUserIds = new Set();
after(async () => {
  if (!process.env.TEST_DATABASE_URL) return;
  const { prisma } = await loadDb();
  await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

const HOUR = 3_600_000;

/** A player, another player, and a confirmed booking of `type` starting `offsetHours` from now. */
const setup = async ({ offsetHours = 0, type = 'CRICKET', status = 'CONFIRMED' } = {}) => {
  const { prisma } = await loadDb();
  const mk = async (label) => {
    const u = await prisma.user.create({ data: { name: label, email: `${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'x' } });
    createdUserIds.add(u.id);
    return u;
  };
  const owner = await mk('owner');
  const player = await mk('player');
  const viewer = await mk('viewer');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Live Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type, pricePerHour: 100, images: [] } });
  const start = new Date(Date.now() + offsetHours * HOUR);
  const end = new Date(start.getTime() + HOUR);
  const capacityWindow = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
  const slot = await prisma.slot.create({ data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end, status: 'BOOKED' } });
  const booking = await prisma.booking.create({
    data: { userId: player.id, turfId: turf.id, courtId: court.id, slotId: slot.id, totalAmount: 100, bookingStatus: status, paymentStatus: 'SUCCESS' },
  });
  return { player, viewer, bookingKey: booking.id };
};

const upload = (bookingKey, extra = {}) => {
  const clientId = `m${crypto.randomBytes(5).toString('hex')}`;
  return { clientId, bookingKey, rev: 'r1', state: sampleState(clientId), summary: sampleSummary(), ...extra };
};

dbTest('sharing needs your own confirmed cricket booking, inside its time', async () => {
  const { service } = await loadDb();
  const { player, viewer, bookingKey } = await setup();
  await assert.rejects(service.shareMatch(viewer.id, upload(bookingKey)), { status: 404 });

  const football = await setup({ type: 'FOOTBALL' });
  await assert.rejects(service.shareMatch(football.player.id, upload(football.bookingKey)), { status: 404 });
  const pending = await setup({ status: 'PENDING' });
  await assert.rejects(service.shareMatch(pending.player.id, upload(pending.bookingKey)), { status: 404 });
  const tooEarly = await setup({ offsetHours: 2 });
  await assert.rejects(service.shareMatch(tooEarly.player.id, upload(tooEarly.bookingKey)), { status: 400 });
  const longAgo = await setup({ offsetHours: -30 });
  await assert.rejects(service.shareMatch(longAgo.player.id, upload(longAgo.bookingKey)), { status: 400 });
  const lateUpload = await setup({ offsetHours: -5 });
  assert.ok((await service.shareMatch(lateUpload.player.id, upload(lateUpload.bookingKey))).code, 'a phone that was offline can share later');

  const body = upload(bookingKey);
  const first = await service.shareMatch(player.id, body);
  assert.match(first.code, /^[A-Z2-9]{6}$/);
  assert.equal(first.version, 1);
  const again = await service.shareMatch(player.id, body);
  assert.deepEqual(again, first, 'sharing the same match again returns the same code');
});

dbTest('uploads build on the stored version; retries are recognised; other phones conflict', async () => {
  const { service } = await loadDb();
  const { player, viewer, bookingKey } = await setup();
  const body = upload(bookingKey);
  await service.shareMatch(player.id, body);
  const next = { baseVersion: 1, rev: 'r2', state: sampleState(body.clientId), summary: sampleSummary() };

  assert.deepEqual(await service.syncMatch(player.id, body.clientId, next), { version: 2 });
  assert.deepEqual(await service.syncMatch(player.id, body.clientId, next), { version: 2 }, 'a retried upload is not applied twice');

  // Another phone still on version 1 with different content.
  await assert.rejects(
    service.syncMatch(player.id, body.clientId, { ...next, rev: 'other-phone' }),
    (error) => error.publicCode === 'VERSION_CONFLICT' && error.details.version === 2,
  );
  // The data must be this match.
  await assert.rejects(service.syncMatch(player.id, body.clientId, { ...next, baseVersion: 2, rev: 'r3', state: sampleState('other1') }), { status: 400 });
  // Nobody else can write to it.
  await assert.rejects(service.syncMatch(viewer.id, body.clientId, { ...next, baseVersion: 2, rev: 'r3' }), { status: 404 });
});

dbTest('viewers watch by code: unchanged replies, no scorer details, live updates', async () => {
  const { service } = await loadDb();
  const { player, viewer, bookingKey } = await setup();
  const body = upload(bookingKey);
  const { code } = await service.shareMatch(player.id, body);

  const seen = await service.watchMatch(viewer.id, code.toLowerCase());
  assert.equal(seen.changed, true);
  assert.equal(seen.match.isScorer, false);
  assert.equal(seen.match.clientId, undefined, 'viewers never get the phone id');
  assert.equal(seen.match.scorerId, undefined);
  assert.equal(seen.match.state.userId, null, 'the scorer account id is never stored');
  assert.equal(seen.match.status, 'live');

  assert.deepEqual(await service.watchMatch(viewer.id, code, 1), { changed: false, version: 1, status: 'live' });

  await service.syncMatch(player.id, body.clientId, { baseVersion: 1, rev: 'r2', state: sampleState(body.clientId), summary: sampleSummary('done') });
  const updated = await service.watchMatch(viewer.id, code, 1);
  assert.equal(updated.changed, true, 'an upload replaces the cached copy at once');
  assert.equal(updated.match.version, 2);
  assert.equal(updated.match.status, 'done');

  const asScorer = await service.watchMatch(player.id, code);
  assert.equal(asScorer.match.isScorer, true);
  assert.equal(asScorer.match.clientId, body.clientId, 'the scorer can continue on another phone');

  const mine = await service.listMyMatches(player.id);
  assert.equal(mine[0].code, code);
  assert.equal(mine[0].status, 'done');
});

dbTest('wrong codes are limited per account', async () => {
  const { service } = await loadDb();
  const { viewer } = await setup();
  for (let i = 0; i < service.MAX_CODE_MISSES; i += 1) {
    await assert.rejects(service.watchMatch(viewer.id, 'ZZZZZZ'), { status: 404 });
  }
  await assert.rejects(service.watchMatch(viewer.id, 'ZZZZZZ'), { status: 429 });
  await assert.rejects(service.watchMatch(viewer.id, 'not a code'), { status: 429 });
});
