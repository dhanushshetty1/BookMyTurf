import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, bookingRepo, paymentRepo] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/booking/booking.repo.js'),
  import('../src/modules/payment/payment.repo.js'),
]);

const createdTurfIds = new Set();
const createdUserIds = new Set();

const makeUser = async (label) => {
  const user = await prisma.user.create({
    data: { name: `Cancel Test ${label}`, email: `cancel-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test-hash' },
  });
  createdUserIds.add(user.id);
  return user;
};

/** A turf with one court and slots starting `offsetsMinutes` from now (each one hour long). */
const setup = async (offsetsMinutes) => {
  const owner = await makeUser('owner');
  const player = await makeUser('player');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Cancel Test Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'CRICKET', pricePerHour: 100, images: [] } });
  const slots = [];
  for (const offset of offsetsMinutes) {
    const start = new Date(Date.now() + offset * 60_000);
    const end = new Date(start.getTime() + 60 * 60_000);
    const capacityWindow = await prisma.capacityWindow.create({
      data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end },
    });
    slots.push(await prisma.slot.create({ data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end } }));
  }
  return { owner, player, turf, court, slots };
};

/** A paid, confirmed online booking group for the player. */
const paidGroup = async (f) => {
  const group = await bookingRepo.createPendingBookingGroupTransaction(f.player.id, f.turf.id,
    f.slots.map((slot) => ({ courtId: f.court.id, slotId: slot.id, bookingType: 'FULL' })));
  const payment = await paymentRepo.createPayment({
    bookingGroupId: group.id, razorpayOrderId: `order_${crypto.randomUUID()}`, amount: group.totalAmount,
    currency: 'INR', platformFee: 3, ownerShare: group.totalAmount - 3, provider: 'RAZORPAY', status: 'PENDING',
  });
  await paymentRepo.markPaymentSuccess({ bookingGroupId: group.id, razorpayOrderId: payment.razorpayOrderId, razorpayPaymentId: `pay_${crypto.randomUUID()}` });
  return { group, payment };
};

const rejects = async (promise, status, pattern) => {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, status);
    if (pattern) assert.match(error.message, pattern);
    return true;
  });
};

after(async () => {
  for (const turfId of createdTurfIds) await prisma.turf.delete({ where: { id: turfId } }).catch(() => {});
  for (const userId of createdUserIds) await prisma.user.delete({ where: { id: userId } }).catch(() => {});
  await prisma.$disconnect();
});

test('a player cancels their own paid booking: every slot is released and a refund is queued', async () => {
  const f = await setup([24 * 60, 25 * 60]);
  const { group, payment } = await paidGroup(f);

  await bookingRepo.cancelBookingByPlayer(group.bookings[1].id, f.player.id);

  const bookings = await prisma.booking.findMany({ where: { bookingGroupId: group.id } });
  assert.ok(bookings.every((b) => b.bookingStatus === 'CANCELLED'));
  const refunds = await prisma.refund.findMany({ where: { paymentId: payment.id } });
  assert.equal(refunds.length, 1);
  const slots = await prisma.slot.findMany({ where: { id: { in: f.slots.map((s) => s.id) } } });
  assert.ok(slots.every((s) => s.status === 'AVAILABLE'), 'the times can be booked again');
});

test('a player cannot cancel someone else\'s booking, and cannot cancel twice', async () => {
  const f = await setup([24 * 60]);
  const { group } = await paidGroup(f);
  const stranger = await makeUser('stranger');

  await rejects(bookingRepo.cancelBookingByPlayer(group.bookings[0].id, stranger.id), 404, /not found/);
  await rejects(bookingRepo.cancelBookingByPlayer(crypto.randomUUID(), f.player.id), 404, /not found/);
  await bookingRepo.cancelBookingByPlayer(group.bookings[0].id, f.player.id);
  await rejects(bookingRepo.cancelBookingByPlayer(group.bookings[0].id, f.player.id), 409, /already cancelled/);
});

test('players can cancel only before the game starts (or the configured notice period)', async () => {
  const f = await setup([60]);
  const { group } = await paidGroup(f);
  process.env.PLAYER_CANCEL_CUTOFF_MINUTES = '120';
  try {
    await rejects(bookingRepo.cancelBookingByPlayer(group.bookings[0].id, f.player.id), 409, /120 minutes/);
  } finally {
    delete process.env.PLAYER_CANCEL_CUTOFF_MINUTES;
  }
  // Default: allowed until the start.
  await bookingRepo.cancelBookingByPlayer(group.bookings[0].id, f.player.id);
});

test('a game that has already been played cannot be cancelled (and refunded) by the turf', async () => {
  const f = await setup([24 * 60]);
  // A booking whose game ended an hour ago (created directly; the booking flow refuses past slots).
  const start = new Date(Date.now() - 2 * 60 * 60_000);
  const end = new Date(Date.now() - 60 * 60_000);
  const capacityWindow = await prisma.capacityWindow.create({ data: { turfId: f.turf.id, resourceKey: `court:${f.court.id}`, startTimeUTC: start, endTimeUTC: end } });
  const slot = await prisma.slot.create({ data: { courtId: f.court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end } });
  const played = await prisma.booking.create({
    data: { turfId: f.turf.id, courtId: f.court.id, slotId: slot.id, userId: f.player.id, totalAmount: 100, bookingStatus: 'CONFIRMED', paymentStatus: 'SUCCESS' },
  });

  await rejects(bookingRepo.updateBookingStatus(played.id, 'CANCELLED', f.owner.id), 409, /already been played/);
  await rejects(bookingRepo.cancelBookingByPlayer(played.id, f.player.id), 409, /already started/);
  assert.equal((await prisma.booking.findUnique({ where: { id: played.id } })).bookingStatus, 'CONFIRMED');
});

test('a player leaving checkout releases the unpaid hold', async () => {
  const f = await setup([24 * 60]);
  const group = await bookingRepo.createPendingBookingGroupTransaction(f.player.id, f.turf.id, [{ courtId: f.court.id, slotId: f.slots[0].id, bookingType: 'FULL' }]);
  await bookingRepo.cancelBookingByPlayer(group.bookings[0].id, f.player.id);
  assert.equal((await prisma.booking.findUnique({ where: { id: group.bookings[0].id } })).bookingStatus, 'CANCELLED');
});

test('booking a slot that has already started is a 409 with a readable message, not a 500', async () => {
  const f = await setup([-10]);
  await rejects(
    bookingRepo.createPendingBookingTransaction(f.player.id, f.turf.id, f.court.id, f.slots[0].id, 'FULL'),
    409,
    /already started/,
  );
});
