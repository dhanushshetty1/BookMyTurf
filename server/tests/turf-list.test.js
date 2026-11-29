import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, turfService, turfRepo] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/turf/turf.service.js'),
  import('../src/modules/turf/turf.repo.js'),
]);

const createdUserIds = new Set();
const createdTurfIds = new Set();

after(async () => {
  await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

/** An IST calendar day `days` from now, as YYYY-MM-DD. */
const istDay = (days) => new Date(Date.now() + days * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);

nodeTest('today ends at the next midnight in India', () => {
  // 10:00 IST on 26 Nov → 00:00 IST on 27 Nov = 18:30 UTC on 26 Nov.
  assert.equal(turfRepo.endOfIstDay(new Date('2026-11-26T04:30:00Z')).toISOString(), '2026-11-26T18:30:00.000Z');
  // 23:50 IST is still the same Indian day; 00:10 IST is the next one.
  assert.equal(turfRepo.endOfIstDay(new Date('2026-11-26T18:20:00Z')).toISOString(), '2026-11-26T18:30:00.000Z');
  assert.equal(turfRepo.endOfIstDay(new Date('2026-11-26T18:40:00Z')).toISOString(), '2026-11-27T18:30:00.000Z');
});

test('the turf list counts open slots for today separately from the next two weeks', async () => {
  const owner = await prisma.user.create({
    data: { name: 'Turf List Owner', email: `turf-list-${crypto.randomUUID()}@example.test`, passwordHash: 'test-hash' },
  });
  createdUserIds.add(owner.id);
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Turf List Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const set = await turfService.createCourtSet(turf.id, { name: 'Badminton courts', type: 'BADMINTON', courtCount: 2, pricePerHour: 400 }, owner.id);
  // Every hour today and tomorrow (past hours today are skipped by the generator).
  await turfService.generateCourtSetSlots(set.id, {
    startDate: istDay(0), endDate: istDay(1), daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '00:00', endTime: '23:00', durationMinutes: 60,
  }, owner.id);

  const now = new Date();
  const listed = (await turfRepo.findAllTurfs()).find((t) => t.id === turf.id);
  assert.ok(listed, 'the new turf is listed');
  for (const court of listed.courts) {
    const upcoming = { courtId: court.id, status: 'AVAILABLE', startTimeUTC: { gt: now } };
    const today = await prisma.slot.count({ where: { ...upcoming, startTimeUTC: { gt: now, lte: turfRepo.endOfIstDay(now) } } });
    const total = await prisma.slot.count({ where: upcoming });
    assert.equal(court.openSlotsToday, today);
    assert.equal(court.openSlotCount, total);
    assert.ok(court.openSlotsToday < court.openSlotCount, 'tomorrow\'s slots are not counted as today');
  }
});

test('one day of availability: only that India day, only the fields the apps use', async () => {
  const owner = await prisma.user.create({
    data: { name: 'Availability Owner', email: `availability-${crypto.randomUUID()}@example.test`, passwordHash: 'test-hash' },
  });
  createdUserIds.add(owner.id);
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Availability Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const set = await turfService.createCourtSet(turf.id, { name: 'Pickleball courts', type: 'PICKLEBALL', courtCount: 2, pricePerHour: 500 }, owner.id);
  await turfService.generateCourtSetSlots(set.id, {
    startDate: istDay(1), endDate: istDay(2), daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '06:00', endTime: '10:00', durationMinutes: 60,
  }, owner.id);

  const day = await turfRepo.findTurfDayAvailability(turf.id, istDay(1));
  assert.equal(day.date, istDay(1));
  assert.equal(day.courts.length, 2);
  for (const court of day.courts) {
    assert.equal(court.slots.length, 4, 'four hourly slots that day, none from the next day');
    for (const slot of court.slots) {
      assert.deepEqual(Object.keys(slot).sort(), ['endTimeUTC', 'id', 'price', 'startTimeUTC', 'status']);
      const ist = new Date(slot.startTimeUTC.getTime() + 330 * 60_000).toISOString().slice(0, 10);
      assert.equal(ist, istDay(1));
    }
  }
  assert.equal(await turfRepo.findTurfDayAvailability(crypto.randomUUID(), istDay(1)), null);

  const detail = await turfRepo.findPublicTurfById(turf.id);
  assert.deepEqual(Object.keys(detail.courts[0].slots[0]).sort(), ['endTimeUTC', 'id', 'price', 'startTimeUTC', 'status']);
});

nodeTest('the booking window is today and the next 6 days, India time', () => {
  // 10:00 IST on 26 Nov → window ends at 00:00 IST on 3 Dec = 18:30 UTC on 2 Dec.
  assert.equal(turfRepo.bookingWindowEnd(new Date('2026-11-26T04:30:00Z')).toISOString(), '2026-12-02T18:30:00.000Z');
});

test('players get one week of slots: the detail, the list counts and day availability stop at the window', async () => {
  const owner = await prisma.user.create({
    data: { name: 'Window Owner', email: `window-${crypto.randomUUID()}@example.test`, passwordHash: 'test-hash' },
  });
  createdUserIds.add(owner.id);
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Window Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await turfService.addCourt(turf.id, { name: 'Pitch', type: 'FOOTBALL', pricePerHour: 1000 }, owner.id);
  await turfService.generateBulkSlots(court.id, {
    startDate: istDay(1), endDate: istDay(10), daysOfWeek: [0, 1, 2, 3, 4, 5, 6], startTime: '06:00', endTime: '08:00', durationMinutes: 60,
  }, owner.id);

  const istDayOf = (d) => new Date(new Date(d).getTime() + 330 * 60_000).toISOString().slice(0, 10);
  const detail = await turfRepo.findPublicTurfById(turf.id);
  const days = [...new Set(detail.courts[0].slots.map((s) => istDayOf(s.startTimeUTC)))].sort();
  assert.deepEqual(days, [1, 2, 3, 4, 5, 6].map(istDay), 'days 1 to 6 only; day 7 onwards is past the window');

  const listed = (await turfRepo.findAllTurfs()).find((t) => t.id === turf.id);
  assert.equal(listed.courts[0].openSlotCount, 12, 'two slots a day for six days');

  const outside = await turfRepo.findTurfDayAvailability(turf.id, istDay(8));
  assert.deepEqual(outside.courts[0].slots, []);
});

test('the venue list filters by search and sport and pages by name', async () => {
  const owner = await prisma.user.create({
    data: { name: 'List Filter Owner', email: `list-filter-${crypto.randomUUID()}@example.test`, passwordHash: 'test-hash' },
  });
  createdUserIds.add(owner.id);
  const tag = crypto.randomUUID().slice(0, 8);
  const make = async (name, location, type) => {
    const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: `${tag} ${name}`, location, facilities: [], images: [] } });
    createdTurfIds.add(turf.id);
    await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type, pricePerHour: 500, images: [] } });
    return turf;
  };
  await make('Alpha Arena', 'Indiranagar', 'FOOTBALL');
  await make('Bravo Box', 'Whitefield', 'CRICKET');
  await make('Charlie Courts', 'Indiranagar', 'BADMINTON');

  const names = (turfs) => turfs.map((t) => t.name.replace(`${tag} `, ''));
  assert.deepEqual(names(await turfRepo.findAllTurfs({ search: tag })), ['Alpha Arena', 'Bravo Box', 'Charlie Courts']);
  assert.deepEqual(names(await turfRepo.findAllTurfs({ search: tag, sport: 'CRICKET' })), ['Bravo Box']);
  assert.deepEqual(names(await turfRepo.findAllTurfs({ search: `${tag} charlie` })), ['Charlie Courts'], 'search is case-insensitive');
  assert.deepEqual(names(await turfRepo.findAllTurfs({ search: tag, limit: 2, offset: 1 })), ['Bravo Box', 'Charlie Courts']);
  assert.equal(await turfRepo.countListedTurfs({ search: tag }), 3);

  const page = await turfService.getAllTurfs({ search: tag, limit: 1 });
  assert.equal(page.turfs.length, 1);
  assert.equal(page.total, 3);
  assert.equal((await turfService.getAllTurfs({ search: tag })).total, null, 'no total without paging');
});
