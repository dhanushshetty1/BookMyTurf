import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, { findOwnerOverview }] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/booking/owner-overview.repo.js'),
]);

const createdTurfIds = new Set();
const createdUserIds = new Set();
after(async () => {
  await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

const HOUR = 3_600_000;
// 10:00 IST on a fixed day, so "today" does not depend on when the test runs.
const NOW = new Date('2027-03-10T04:30:00.000Z');

test('today: games merged per group, walk-ins counted in, and the last 7 days', async () => {
  const mkUser = async (label) => {
    const user = await prisma.user.create({ data: { name: label, email: `${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'x' } });
    createdUserIds.add(user.id);
    return user;
  };
  const owner = await mkUser('owner');
  const player = await mkUser('player');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Overview Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'FOOTBALL', pricePerHour: 500, images: [] } });

  const slotAt = async (start, status) => {
    const end = new Date(start.getTime() + HOUR);
    const capacityWindow = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
    return prisma.slot.create({ data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end, status, price: 500 } });
  };
  const book = (slot, data) => prisma.booking.create({
    data: { turfId: turf.id, courtId: court.id, slotId: slot.id, totalAmount: 500, bookingStatus: 'CONFIRMED', paymentStatus: 'SUCCESS', ...data },
  });

  // Today: a two-slot online game (8–10), a walk-in (12–13), an open slot (14), a blocked one (15), a cancelled game (16).
  const group = await prisma.bookingGroup.create({ data: { turfId: turf.id, userId: player.id, totalAmount: 1000, expiresAt: NOW, bookingStatus: 'CONFIRMED', paymentStatus: 'SUCCESS' } });
  for (const offset of [-2, -1]) await book(await slotAt(new Date(NOW.getTime() + offset * HOUR), 'BOOKED'), { userId: player.id, bookingGroupId: group.id });
  await book(await slotAt(new Date(NOW.getTime() + 2 * HOUR), 'BOOKED'), { isOffline: true, guestName: 'Walk In', guestPhone: '9999999999' });
  await slotAt(new Date(NOW.getTime() + 4 * HOUR), 'AVAILABLE');
  await slotAt(new Date(NOW.getTime() + 5 * HOUR), 'BLOCKED');
  await book(await slotAt(new Date(NOW.getTime() + 6 * HOUR), 'AVAILABLE'), { userId: player.id, bookingStatus: 'CANCELLED' });
  // Three days ago, and ten days ago (prior week).
  await book(await slotAt(new Date(NOW.getTime() - 72 * HOUR), 'BOOKED'), { userId: player.id });
  await book(await slotAt(new Date(NOW.getTime() - 240 * HOUR), 'BOOKED'), { userId: player.id, totalAmount: 750 });

  const overview = await findOwnerOverview(owner.id, NOW);

  assert.equal(overview.date, '2027-03-10');
  // Walk-ins count with online bookings; the cancelled game does not count.
  assert.deepEqual(overview.today, { games: 2, revenue: 1500 });
  assert.equal(overview.today.onlineRevenue, undefined); // no online / walk-in split is sent

  assert.equal(overview.schedule.length, 2);
  const [first, second] = overview.schedule;
  assert.equal(first.slotCount, 2);
  assert.equal(first.totalAmount, 1000);
  assert.equal(new Date(first.endTimeUTC).getTime() - new Date(first.startTimeUTC).getTime(), 2 * HOUR);
  assert.equal(second.customerName, 'Walk In');
  assert.equal(second.isOffline, true);

  // The last 7 days: today's two games and the one three days ago; ten days ago is outside.
  assert.deepEqual(overview.week, { games: 3, revenue: 2000 });

  const stranger = await mkUser('stranger');
  const empty = await findOwnerOverview(stranger.id, NOW);
  assert.equal(empty.today.games, 0);
  assert.equal(empty.schedule.length, 0);
});
