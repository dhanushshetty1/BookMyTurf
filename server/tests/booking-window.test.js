import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';
import { withinBookingWindow } from '../src/core/utils/booking-window.js';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, bookingRepo] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/booking/booking.repo.js'),
]);

const createdTurfIds = new Set();
const createdUserIds = new Set();
after(async () => {
  await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

nodeTest('the booking window ends at midnight India time after its seventh day', () => {
  const now = new Date('2026-11-26T04:30:00Z'); // Thu 10:00 IST
  assert.equal(withinBookingWindow('2026-12-02T18:00:00Z', now), true, 'Wed 2 Dec 23:30 IST is day 7');
  assert.equal(withinBookingWindow('2026-12-02T18:30:00Z', now), false, 'Thu 3 Dec 00:00 IST is day 8');
});

test('online bookings beyond the window are refused; inside it they go through', async () => {
  const mk = async (label) => {
    const u = await prisma.user.create({ data: { name: label, email: `${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'x' } });
    createdUserIds.add(u.id);
    return u;
  };
  const owner = await mk('window-owner');
  const player = await mk('window-player');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Window Pay Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'CRICKET', pricePerHour: 100, images: [] } });
  const slotInDays = async (days) => {
    const start = new Date(Date.now() + days * 24 * 3_600_000);
    const end = new Date(start.getTime() + 3_600_000);
    const window = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
    return prisma.slot.create({ data: { courtId: court.id, capacityWindowId: window.id, startTimeUTC: start, endTimeUTC: end } });
  };
  const far = await slotInDays(8);
  await assert.rejects(
    bookingRepo.createPendingBookingGroupTransaction(player.id, turf.id, [{ courtId: court.id, slotId: far.id, bookingType: 'FULL' }]),
    (error) => error.status === 409 && /7 days ahead/.test(error.message),
  );
  const near = await slotInDays(2);
  const group = await bookingRepo.createPendingBookingGroupTransaction(player.id, turf.id, [{ courtId: court.id, slotId: near.id, bookingType: 'FULL' }]);
  assert.ok(group?.id);
});
