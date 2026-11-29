import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, bookingRepo, bookingService] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/booking/booking.repo.js'),
  import('../src/modules/booking/booking.service.js'),
]);

const createdTurfIds = new Set();
const createdUserIds = new Set();
after(async () => {
  await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

const HOUR = 3_600_000;

/** A player with one booking per offset (hours from now; negative = past), one hour each. */
const setup = async (offsetsHours, { groupLast = 0, status = 'CONFIRMED' } = {}) => {
  const mk = async (label) => {
    const u = await prisma.user.create({ data: { name: label, email: `${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'x' } });
    createdUserIds.add(u.id);
    return u;
  };
  const owner = await mk('owner');
  const player = await mk('player');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Mine Turf', location: 'Test', facilities: [], images: ['big.jpg'] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'CRICKET', pricePerHour: 100, images: [] } });
  // The oldest `groupLast` bookings form one multi-slot game.
  const group = groupLast ? await prisma.bookingGroup.create({ data: { turfId: turf.id, userId: player.id, totalAmount: 100 * groupLast, expiresAt: new Date(), bookingStatus: 'CONFIRMED', paymentStatus: 'SUCCESS' } }) : null;
  const sorted = [...offsetsHours].sort((a, b) => a - b);
  for (const [i, offset] of sorted.entries()) {
    const start = new Date(Date.now() + offset * HOUR);
    const end = new Date(start.getTime() + HOUR);
    const capacityWindow = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
    const slot = await prisma.slot.create({ data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end, status: 'BOOKED' } });
    await prisma.booking.create({
      data: {
        userId: player.id, turfId: turf.id, courtId: court.id, slotId: slot.id, totalAmount: 100,
        bookingStatus: status, paymentStatus: 'SUCCESS', bookingGroupId: group && i < groupLast ? group.id : null,
      },
    });
  }
  return player;
};

test('upcoming games, then past games in pages; lean fields; played count', async () => {
  const player = await setup([5, 30, -2, -4, -6, -8, -10]);
  const first = await bookingRepo.findMyBookings(player.id, { pastLimit: 2 });
  assert.equal(first.upcoming.length, 2);
  assert.ok(first.upcoming[0].slot.startTimeUTC < first.upcoming[1].slot.startTimeUTC, 'soonest first');
  assert.equal(first.past.length, 2);
  assert.ok(first.past[0].slot.startTimeUTC > first.past[1].slot.startTimeUTC, 'most recent first');
  assert.ok(first.pastCursor);
  const b = first.upcoming[0];
  assert.deepEqual(Object.keys(b.turf).sort(), ['googleMapsUrl', 'id', 'location', 'name'], 'no venue photos or owner data');
  assert.deepEqual(Object.keys(b.court).sort(), ['id', 'name', 'type']);
  assert.equal('paymentTxId' in b, false);

  const ids = new Set([...first.past.map((x) => x.id)]);
  let cursor = first.pastCursor;
  let pages = 1;
  while (cursor) {
    const next = await bookingRepo.findMyBookings(player.id, { before: new Date(cursor), pastLimit: 2, withUpcoming: false });
    assert.deepEqual(next.upcoming, []);
    next.past.forEach((x) => ids.add(x.id));
    cursor = next.pastCursor;
    pages += 1;
  }
  assert.equal(ids.size, 5, 'every past booking once over all pages');
  assert.equal(pages, 3);

  const page = await bookingService.getMyBookingsPage(player.id);
  assert.equal(page.played, 5);
  assert.equal(page.bookings.length, 2 + 5, 'the default page holds up to 50 past games');
});

test('a page never splits a multi-slot game', async () => {
  // Past: -2 alone, then -6/-5/-4 as one game (the three oldest).
  const player = await setup([-2, -4, -5, -6], { groupLast: 3 });
  const first = await bookingRepo.findMyBookings(player.id, { pastLimit: 2 });
  const groups = first.past.filter((b) => b.bookingGroupId);
  assert.equal(groups.length, 3, 'the whole game comes along with its first row');
});

test('cancelled games are listed but not counted as played', async () => {
  const player = await setup([-3], { status: 'CANCELLED' });
  const page = await bookingService.getMyBookingsPage(player.id);
  assert.equal(page.bookings.length, 1);
  assert.equal(page.played, 0);
});

test('owners get recent bookings first, then older ones a page at a time', async () => {
  const DAY = 24;
  const player = await setup([-40 * DAY, -35 * DAY, -1 * DAY, 1 * DAY]);
  const turf = await prisma.turf.findFirst({ where: { bookings: { some: { userId: player.id } } }, select: { ownerId: true } });
  const recent = await bookingRepo.findOwnerBookings(turf.ownerId);
  assert.equal(recent.bookings.length, 2, 'last 30 days and upcoming');
  assert.deepEqual(Object.keys(recent.bookings[0].turf).sort(), ['id', 'location', 'name']);
  assert.ok(recent.olderCursor);
  const older = await bookingRepo.findOwnerBookings(turf.ownerId, { before: new Date(recent.olderCursor) });
  assert.equal(older.bookings.length, 2);
  assert.equal(older.olderCursor, null);

  const fresh = await setup([1 * DAY]);
  const freshTurf = await prisma.turf.findFirst({ where: { bookings: { some: { userId: fresh.id } } }, select: { ownerId: true } });
  assert.equal((await bookingRepo.findOwnerBookings(freshTurf.ownerId)).olderCursor, null, 'no button when there is nothing older');
});
