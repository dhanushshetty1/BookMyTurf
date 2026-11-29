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

test('an owner can block a slot and reopen it', async () => {
  const owner = await prisma.user.create({ data: { name: 'owner', email: `owner-${crypto.randomUUID()}@example.test`, passwordHash: 'x', role: 'OWNER' } });
  createdUserIds.add(owner.id);
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Status Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'FOOTBALL', pricePerHour: 500, images: [] } });
  const start = new Date(Date.now() + 48 * HOUR);
  const end = new Date(start.getTime() + HOUR);
  const capacityWindow = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
  const slot = await prisma.slot.create({ data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end, price: 500, status: 'AVAILABLE' } });

  const blocked = await turfService.updateSlotStatus(slot.id, 'BLOCKED', owner.id);
  assert.equal(blocked.status, 'BLOCKED');

  const reopened = await turfService.updateSlotStatus(slot.id, 'AVAILABLE', owner.id);
  assert.equal(reopened.status, 'AVAILABLE');
  assert.equal(reopened.blockReason, null);

  // A day blocked as a holiday (with a reason) reopens too.
  await turfService.blockDate(court.id, new Date(start.getTime() + 330 * 60_000).toISOString().slice(0, 10), 'Holiday', owner.id);
  assert.equal((await prisma.slot.findUnique({ where: { id: slot.id } })).status, 'BLOCKED');
  const afterHoliday = await turfService.updateSlotStatus(slot.id, 'AVAILABLE', owner.id);
  assert.equal(afterHoliday.status, 'AVAILABLE');
});
