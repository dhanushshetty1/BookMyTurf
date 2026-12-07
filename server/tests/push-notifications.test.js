// Push notifications end to end in the database: booking events queue the right pushes, and the
// worker sends them only to phones that are still signed in.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, bookingRepo, paymentRepo, pushRepo, { processDuePushNotifications }] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/booking/booking.repo.js'),
  import('../src/modules/payment/payment.repo.js'),
  import('../src/core/services/push-outbox.repo.js'),
  import('../src/core/workers/push-notification.worker.js'),
]);

const createdTurfIds = new Set();
const createdUserIds = new Set();

after(async () => {
  if (process.env.TEST_DATABASE_URL) {
    await prisma.pushOutbox.deleteMany({ where: { userId: { in: [...createdUserIds] } } });
    for (const turfId of createdTurfIds) await prisma.turf.delete({ where: { id: turfId } }).catch(() => {});
    for (const userId of createdUserIds) await prisma.user.delete({ where: { id: userId } }).catch(() => {});
  }
  await prisma.$disconnect();
});

const makeUser = async (label) => {
  const user = await prisma.user.create({
    data: { name: `Push Test ${label}`, email: `push-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test-hash' },
  });
  createdUserIds.add(user.id);
  return user;
};

const setup = async () => {
  const owner = await makeUser('owner');
  const player = await makeUser('player');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Push Test Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'FOOTBALL', pricePerHour: 100, images: [] } });
  const start = new Date(Date.now() + 24 * 60 * 60_000);
  const end = new Date(start.getTime() + 60 * 60_000);
  const capacityWindow = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
  const slot = await prisma.slot.create({ data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end } });
  return { owner, player, turf, court, slot };
};

// MOCK payments: cancelling them queues no refund, so this file never races the refund-worker tests.
const paidGroup = async (f) => {
  const group = await bookingRepo.createPendingBookingGroupTransaction(f.player.id, f.turf.id, [{ courtId: f.court.id, slotId: f.slot.id, bookingType: 'FULL' }]);
  const payment = await paymentRepo.createPayment({
    bookingGroupId: group.id, razorpayOrderId: `order_${crypto.randomUUID()}`, amount: group.totalAmount,
    currency: 'INR', platformFee: 3, ownerShare: group.totalAmount - 3, provider: 'MOCK', status: 'PENDING',
  });
  await paymentRepo.markPaymentSuccess({ bookingGroupId: group.id, razorpayOrderId: payment.razorpayOrderId, razorpayPaymentId: `pay_${crypto.randomUUID()}` });
  return group;
};

const queued = async (userId) => (await prisma.pushOutbox.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } })).map((p) => p.title);

test('a paid booking queues "You\'re booked" for the player and "New booking" for the owner', async () => {
  const f = await setup();
  await paidGroup(f);
  assert.deepEqual(await queued(f.player.id), ["You're booked"]);
  assert.deepEqual(await queued(f.owner.id), ['New booking at Push Test Turf']);
});

test('the venue calling a game off pushes to the player; the player cancelling does not', async () => {
  const f = await setup();
  const group = await paidGroup(f);
  await bookingRepo.updateBookingStatus(group.bookings[0].id, 'CANCELLED', f.owner.id);
  assert.deepEqual(await queued(f.player.id), ["You're booked", 'Game called off']);

  const g = await setup();
  const own = await paidGroup(g);
  await bookingRepo.cancelBookingByPlayer(own.bookings[0].id, g.player.id);
  assert.deepEqual(await queued(g.player.id), ["You're booked"]);
});

test('the worker sends to signed-in phones only, and forgets signed-out and unregistered ones', async () => {
  const user = await makeUser('devices');
  await pushRepo.savePushToken(user.id, 'ExponentPushToken[old-phone]', 'android');
  // Signed out everywhere after the old phone last reported in.
  await prisma.pushToken.update({ where: { token: 'ExponentPushToken[old-phone]' }, data: { updatedAt: new Date(Date.now() - 60_000) } });
  await prisma.user.update({ where: { id: user.id }, data: { sessionEndedAt: new Date(Date.now() - 30_000) } });
  await pushRepo.savePushToken(user.id, 'ExponentPushToken[new-phone]', 'ios');
  await pushRepo.savePushToken(user.id, 'ExponentPushToken[gone-phone]', 'ios');
  await prisma.pushOutbox.create({ data: { eventKey: `test:${crypto.randomUUID()}`, userId: user.id, title: 'Hello', body: 'There', data: { path: '/account' } } });

  const sent = [];
  const send = async (tokens, message) => { sent.push({ tokens: [...tokens].sort(), title: message.title }); return ['ExponentPushToken[gone-phone]']; };
  // Other tests' rows may be due too: keep sending until this one is done.
  for (let i = 0; i < 10 && !(await prisma.pushOutbox.findFirst({ where: { userId: user.id, status: 'SENT' } })); i += 1) {
    await processDuePushNotifications({ send });
  }

  const mine = sent.find((s) => s.title === 'Hello');
  assert.deepEqual(mine.tokens, ['ExponentPushToken[gone-phone]', 'ExponentPushToken[new-phone]']);
  const row = await prisma.pushOutbox.findFirst({ where: { userId: user.id } });
  assert.equal(row.status, 'SENT');
  assert.equal(row.deviceCount, 2);
  const left = (await prisma.pushToken.findMany({ where: { userId: user.id } })).map((t) => t.token);
  assert.deepEqual(left, ['ExponentPushToken[new-phone]']);
});

test('a phone token moves to whoever signs in on it last, and sign-out removes it', async () => {
  const a = await makeUser('a');
  const b = await makeUser('b');
  const token = `ExponentPushToken[shared-${crypto.randomUUID().slice(0, 8)}]`;
  await pushRepo.savePushToken(a.id, token, 'android');
  await pushRepo.savePushToken(b.id, token, 'android');
  assert.equal((await prisma.pushToken.findUnique({ where: { token } })).userId, b.id);
  await pushRepo.removePushToken(token);
  assert.equal(await prisma.pushToken.findUnique({ where: { token } }), null);
});
