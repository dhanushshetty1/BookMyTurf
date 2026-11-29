import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, turfService] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/turf/turf.service.js'),
]);

const createdTurfIds = new Set();
const createdUserIds = new Set();
after(async () => {
  await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

const HOUR = 3_600_000;

test('linking cricket and football on one ground shares only the slots still to come', async () => {
  const owner = await prisma.user.create({ data: { name: 'Link Owner', email: `link-${crypto.randomUUID()}@example.test`, passwordHash: 'x' } });
  createdUserIds.add(owner.id);
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Link Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Ground', type: 'CRICKET', pricePerHour: 1000, images: [] } });
  for (const offset of [-48, 2, 3, 26]) {
    const start = new Date(Date.now() + offset * HOUR);
    const end = new Date(start.getTime() + HOUR);
    const window = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
    await prisma.slot.create({ data: { courtId: court.id, capacityWindowId: window.id, startTimeUTC: start, endTimeUTC: end } });
  }

  await turfService.updateCourt(court.id, { type: 'CRICKET_FOOTBALL' }, owner.id);

  const courts = await prisma.court.findMany({ where: { turfId: turf.id }, include: { slots: { orderBy: { startTimeUTC: 'asc' } } } });
  const cricket = courts.find((c) => c.type === 'CRICKET');
  const football = courts.find((c) => c.type === 'FOOTBALL');
  assert.ok(cricket.sharedCourtGroupId && cricket.sharedCourtGroupId === football.sharedCourtGroupId);
  assert.equal(football.slots.length, 3, 'only the three future slots are copied');
  assert.equal(cricket.slots.length, 4, 'the cricket court keeps its past slot');
  for (const slot of football.slots) {
    const twin = cricket.slots.find((s) => s.startTimeUTC.getTime() === slot.startTimeUTC.getTime());
    assert.equal(slot.capacityWindowId, twin.capacityWindowId, 'both sports share one capacity window per time');
  }
});
