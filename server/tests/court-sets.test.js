import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, turfService, bookingRepo] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/turf/turf.service.js'),
  import('../src/modules/booking/booking.repo.js'),
]);

const createdUserIds = new Set();
const createdTurfIds = new Set();

const makeUser = async (label) => {
  const user = await prisma.user.create({
    data: { name: `Court Set ${label}`, email: `court-set-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test-hash' },
  });
  createdUserIds.add(user.id);
  return user;
};

/** An IST calendar day a week ahead, as YYYY-MM-DD. */
const dayAhead = (days = 3) => new Date(Date.now() + days * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);
/** UTC instant of an IST wall-clock time on `day`. */
const istTime = (day, hhmm) => new Date(`${day}T${hhmm}:00+05:30`);

const setup = async (courtCount = 3, overrides = {}) => {
  const owner = await makeUser('owner');
  const player = await makeUser('player');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Court Set Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const set = await turfService.createCourtSet(turf.id, {
    name: 'Tennis courts', type: 'TENNIS', courtCount, courtNamePrefix: 'Court', surface: 'HARD', isIndoor: false, pricePerHour: 600, weekendPricePerHour: 800, ...overrides,
  }, owner.id);
  return { owner, player, turf, set };
};

const generateDay = (f, day, extra = {}) => turfService.generateCourtSetSlots(f.set.id, {
  startDate: day, endDate: day, daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '06:00', endTime: '09:00', durationMinutes: 60, ...extra,
}, f.owner.id);

const anyCourt = (f, day, hhmm) => ({ courtSetId: f.set.id, startTimeUTC: istTime(day, hhmm).toISOString() });
const book = (f, items, userId = f.player.id) => bookingRepo.createPendingBookingGroupTransaction(userId, f.turf.id, items);
const courtNames = (group) => group.bookings.map((b) => b.court.name);

const rejects = async (promise, status, pattern) => {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, status, error.message);
    if (pattern) assert.match(error.message, pattern);
    return true;
  });
};

after(async () => {
  for (const turfId of createdTurfIds) await prisma.turf.delete({ where: { id: turfId } }).catch(() => {});
  for (const userId of createdUserIds) await prisma.user.delete({ where: { id: userId } }).catch(() => {});
  await prisma.$disconnect();
});

test('creating a court set makes every court at once, numbered and priced alike', async () => {
  const f = await setup(8);
  assert.deepEqual(f.set.courts.map((c) => c.name), ['Court 1', 'Court 2', 'Court 3', 'Court 4', 'Court 5', 'Court 6', 'Court 7', 'Court 8']);
  const courts = await prisma.court.findMany({ where: { courtSetId: f.set.id } });
  assert.equal(courts.length, 8);
  assert.ok(courts.every((c) => c.type === 'TENNIS' && c.pricePerHour === 600 && c.weekendPricePerHour === 800 && !c.allowHalfCourtBooking));
});

test('badminton: a hall of wooden indoor courts is a court set and books like any other', async () => {
  const f = await setup(4, { name: 'Badminton courts', type: 'BADMINTON', surface: 'WOOD', isIndoor: true, pricePerHour: 400, weekendPricePerHour: null });
  const courts = await prisma.court.findMany({ where: { courtSetId: f.set.id } });
  assert.equal(courts.length, 4);
  assert.ok(courts.every((c) => c.type === 'BADMINTON'));
  const day = dayAhead(5);
  await generateDay(f, day);
  const group = await book(f, [anyCourt(f, day, '06:00')]);
  assert.equal(group.bookings.length, 1);
  assert.equal(group.bookings[0].court.courtSetId, f.set.id);
});

test('badminton is accepted by the court and court-set validation', async () => {
  const { createCourtSetSchema } = await import('../src/modules/turf/turf.validation.js');
  const parsed = createCourtSetSchema.safeParse({ body: { name: 'Badminton courts', type: 'BADMINTON', courtCount: 6, pricePerHour: 400 }, params: { id: crypto.randomUUID() }, query: {} });
  assert.equal(parsed.success, true, JSON.stringify(parsed.error?.issues));
});

test('re-pricing the set re-prices every court; adding courts continues the numbering up to the limit', async () => {
  const f = await setup(2);
  await turfService.updateCourtSet(f.set.id, { pricePerHour: 750, weekendPricePerHour: null }, f.owner.id);
  const courts = await prisma.court.findMany({ where: { courtSetId: f.set.id } });
  assert.ok(courts.every((c) => c.pricePerHour === 750 && c.weekendPricePerHour === null));

  const grown = await turfService.addCourtsToSet(f.set.id, 2, f.owner.id);
  assert.deepEqual(grown.courts.map((c) => c.name), ['Court 1', 'Court 2', 'Court 3', 'Court 4']);
  assert.ok((await prisma.court.findMany({ where: { courtSetId: f.set.id } })).every((c) => c.pricePerHour === 750));
  await rejects(turfService.addCourtsToSet(f.set.id, 27, f.owner.id), 400, /at most 30/);
});

test('only the owner can manage a set', async () => {
  const f = await setup(1);
  const stranger = await makeUser('stranger');
  await rejects(turfService.updateCourtSet(f.set.id, { name: 'Mine now' }, stranger.id), 403);
  await rejects(turfService.addCourtsToSet(f.set.id, 1, stranger.id), 403);
  await rejects(generateDay({ ...f, owner: stranger }, dayAhead()), 403);
});

test('a court in a set keeps its own name and status, but pricing stays on the set', async () => {
  const f = await setup(2);
  const [court] = f.set.courts;
  await rejects(turfService.updateCourt(court.id, { pricePerHour: 999 }, f.owner.id), 400, /court set/);
  const renamed = await turfService.updateCourt(court.id, { name: 'Centre Court', status: 'MAINTENANCE' }, f.owner.id);
  assert.equal(renamed.name, 'Centre Court');
  assert.equal(renamed.status, 'MAINTENANCE');
});

test('slots are generated for every court in one request, or only for the chosen courts', async () => {
  const f = await setup(3);
  const day = dayAhead();
  const all = await generateDay(f, day);
  assert.equal(all.count, 9); // 3 courts × 3 hours

  const g = await setup(3);
  const result = await generateDay(g, day, { courtIds: [g.set.courts[0].id] });
  assert.equal(result.count, 3);
  await rejects(generateDay(g, day, { courtIds: [f.set.courts[0].id] }), 400, /not part of this court set/);
});

test('a holiday on some courts blocks only those courts', async () => {
  const f = await setup(3);
  const day = dayAhead();
  await generateDay(f, day);
  await turfService.blockCourtSetDate(f.set.id, { date: day, courtIds: [f.set.courts[2].id] }, f.owner.id);
  const blocked = await prisma.slot.findMany({ where: { court: { courtSetId: f.set.id }, status: 'BLOCKED' }, select: { courtId: true } });
  assert.equal(blocked.length, 3);
  assert.ok(blocked.every((s) => s.courtId === f.set.courts[2].id));
});

test('"any court" books a different free court for each request until the time is full', async () => {
  const f = await setup(3);
  const day = dayAhead();
  await generateDay(f, day);

  const first = await book(f, [anyCourt(f, day, '07:00')]);
  const second = await book(f, [anyCourt(f, day, '07:00')]);
  const third = await book(f, [anyCourt(f, day, '07:00')]);
  assert.deepEqual([...courtNames(first), ...courtNames(second), ...courtNames(third)], ['Court 1', 'Court 2', 'Court 3']);
  await rejects(book(f, [anyCourt(f, day, '07:00')]), 409, /No court is free/);
  // The set's price: 600 on weekdays, 800 at weekends (the day is a week from today).
  const weekend = [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
  assert.equal(first.bookings[0].totalAmount, weekend ? 800 : 600);
});

test('"any court" keeps a player on the same court for back-to-back hours, and skips blocked or closed courts', async () => {
  const f = await setup(3);
  const day = dayAhead();
  await generateDay(f, day);
  // Court 1 is taken at 07:00, so the two-hour booking starts on Court 2 and stays there.
  await book(f, [anyCourt(f, day, '07:00')]);
  const twoHours = await book(f, [anyCourt(f, day, '08:00'), anyCourt(f, day, '07:00')]);
  const byStart = [...twoHours.bookings].sort((a, b) => a.slot.startTimeUTC - b.slot.startTimeUTC);
  assert.deepEqual(byStart.map((b) => b.court.name), ['Court 2', 'Court 2']);

  const g = await setup(3);
  await generateDay(g, day);
  await turfService.updateCourt(g.set.courts[0].id, { status: 'MAINTENANCE' }, g.owner.id);
  await turfService.blockCourtSetTimeRange(g.set.id, { date: day, startTime: '06:00', endTime: '07:00', courtIds: [g.set.courts[1].id] }, g.owner.id);
  assert.deepEqual(courtNames(await book(g, [anyCourt(g, day, '06:00')])), ['Court 3']);
});

test('"any court" mixes with a chosen court and never double-books it', async () => {
  const f = await setup(2);
  const day = dayAhead();
  await generateDay(f, day);
  const court1Slot = await prisma.slot.findFirst({ where: { courtId: f.set.courts[0].id, startTimeUTC: istTime(day, '06:00') } });
  const group = await book(f, [anyCourt(f, day, '06:00'), { courtId: f.set.courts[0].id, slotId: court1Slot.id, bookingType: 'FULL' }]);
  assert.deepEqual(courtNames(group).sort(), ['Court 1', 'Court 2']);
  await rejects(book(f, [anyCourt(f, day, '06:00')]), 409);
});

test('simultaneous "any court" requests never put two players on one court', async () => {
  const f = await setup(2);
  const day = dayAhead();
  await generateDay(f, day);
  const players = await Promise.all([1, 2, 3, 4].map((n) => makeUser(`racer${n}`)));
  const results = await Promise.allSettled(players.map((p) => book(f, [anyCourt(f, day, '08:00')], p.id)));
  const won = results.filter((r) => r.status === 'fulfilled').map((r) => r.value.bookings[0].court.name).sort();
  assert.deepEqual(won, ['Court 1', 'Court 2']);
  assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.status === 409));
});

test('a set from another turf cannot be booked through this turf', async () => {
  const f = await setup(1);
  const g = await setup(1);
  const day = dayAhead();
  await generateDay(g, day);
  await rejects(bookingRepo.createPendingBookingGroupTransaction(f.player.id, f.turf.id, [anyCourt(g, day, '06:00')]), 400, /Invalid booking selection/);
});

test('deleting: the last court takes its set with it; a set with bookings cannot be deleted', async () => {
  const f = await setup(1);
  await turfService.deleteCourt(f.set.courts[0].id, f.owner.id);
  assert.equal(await prisma.courtSet.count({ where: { id: f.set.id } }), 0);

  const g = await setup(2);
  const day = dayAhead();
  await generateDay(g, day);
  await book(g, [anyCourt(g, day, '06:00')]);
  await rejects(turfService.deleteCourtSet(g.set.id, g.owner.id), 409, /booking history/);
  assert.equal(await prisma.court.count({ where: { courtSetId: g.set.id } }), 2);
});
