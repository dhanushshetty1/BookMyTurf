import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, bookingRepo, paymentRepo, checkInRepo, rescheduleRepo] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/booking/booking.repo.js'),
  import('../src/modules/payment/payment.repo.js'),
  import('../src/modules/booking/check-in.repo.js'),
  import('../src/modules/booking/reschedule.repo.js'),
]);

const createdTurfIds = new Set();
const createdUserIds = new Set();
const MIN = 60_000;

const makeUser = async (label) => {
  const user = await prisma.user.create({
    data: { name: `Moves Test ${label}`, email: `moves-${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'test-hash' },
  });
  createdUserIds.add(user.id);
  return user;
};

const addSlot = async (turf, court, offsetMinutes) => {
  const start = new Date(Date.now() + offsetMinutes * MIN);
  const end = new Date(start.getTime() + 60 * MIN);
  const capacityWindow = await prisma.capacityWindow.create({
    data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end },
  });
  return prisma.slot.create({ data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end } });
};

/** A venue with a cricket court (slots at `offsets` minutes from now) and a pricier football court. */
const setup = async (offsets) => {
  const owner = await makeUser('owner');
  const player = await makeUser('player');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Moves Test Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Pitch 1', type: 'CRICKET', pricePerHour: 1000, weekendPricePerHour: 1000, images: [] } });
  const football = await prisma.court.create({ data: { turfId: turf.id, name: 'Five', type: 'FOOTBALL', pricePerHour: 1000, images: [] } });
  const slots = [];
  for (const offset of offsets) slots.push(await addSlot(turf, court, offset));
  return { owner, player, turf, court, football, slots };
};

const paidBooking = async (f, slots) => {
  const group = await bookingRepo.createPendingBookingGroupTransaction(f.player.id, f.turf.id,
    slots.map((slot) => ({ courtId: f.court.id, slotId: slot.id, bookingType: 'FULL' })));
  const payment = await paymentRepo.createPayment({
    bookingGroupId: group.id, razorpayOrderId: `order_${crypto.randomUUID()}`, amount: group.totalAmount,
    currency: 'INR', platformFee: 3, ownerShare: group.totalAmount - 3, provider: 'RAZORPAY', status: 'PENDING',
  });
  await paymentRepo.markPaymentSuccess({ bookingGroupId: group.id, razorpayOrderId: payment.razorpayOrderId, razorpayPaymentId: `pay_${crypto.randomUUID()}` });
  return prisma.booking.findMany({ where: { bookingGroupId: group.id }, include: { slot: true } });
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

test('the venue checks in a pass by QR or code; the player sees it; other owners cannot', async () => {
  const f = await setup([30]);
  const [booking] = await paidBooking(f, f.slots);
  const stranger = await makeUser('other-owner');

  await rejects(checkInRepo.checkInByCode(booking.bookingCode, stranger.id), 404);
  const first = await checkInRepo.checkInByCode(`turfarena:entry:${booking.bookingCode}`, f.owner.id);
  assert.equal(first.alreadyCheckedIn, false);
  assert.deepEqual(first.courts, ['Pitch 1']);
  const again = await checkInRepo.checkInByCode(booking.bookingCode, f.owner.id);
  assert.equal(again.alreadyCheckedIn, true);
  assert.equal(again.checkedInAt.getTime(), first.checkedInAt.getTime());

  const status = await checkInRepo.checkInStatus(booking.id, f.player.id);
  assert.ok(status.checkedInAt);
  await rejects(checkInRepo.checkInStatus(booking.id, stranger.id), 404);
});

test('check-in waits until an hour before the game', async () => {
  const f = await setup([3 * 60]);
  const [booking] = await paidBooking(f, f.slots);
  await rejects(checkInRepo.checkInByCode(booking.bookingCode, f.owner.id), 409, /Check-in opens/);
});

test('a venue cancellation is recorded with its reason; a player one says the player', async () => {
  const f = await setup([24 * 60, 26 * 60]);
  const [venueBooking] = await paidBooking(f, [f.slots[0]]);
  const [playerBooking] = await paidBooking(f, [f.slots[1]]);

  await bookingRepo.updateBookingStatus(venueBooking.id, 'CANCELLED', f.owner.id, 'Rain');
  await bookingRepo.cancelBookingByPlayer(playerBooking.id, f.player.id);

  const [byVenue, byPlayer] = await Promise.all([venueBooking.id, playerBooking.id].map((id) => prisma.booking.findUnique({ where: { id } })));
  assert.equal(byVenue.cancelledBy, 'VENUE');
  assert.equal(byVenue.cancelReason, 'Rain');
  assert.equal(byPlayer.cancelledBy, 'PLAYER');

  const { upcoming } = await bookingRepo.findMyBookings(f.player.id);
  const shown = upcoming.find((b) => b.id === venueBooking.id);
  assert.equal(shown.cancelledBy, 'VENUE');
  assert.equal(shown.bookingGroup.payment.refund.amountPaise, 100_000);
});

test('a player moves a booking to another free time at the same price, once', async () => {
  const f = await setup([24 * 60, 25 * 60, 26 * 60]);
  const [booking] = await paidBooking(f, [f.slots[0]]);
  const day = new Date(f.slots[1].startTimeUTC.getTime() + 330 * MIN).toISOString().slice(0, 10);

  const options = await rescheduleRepo.rescheduleOptions(booking.id, f.player.id, day);
  assert.equal(options.canMove, true);
  assert.ok(options.slots.some((s) => s.slotId === f.slots[1].id));
  assert.ok(!options.slots.some((s) => s.slotId === f.slots[0].id), 'not its own time');

  const moved = await rescheduleRepo.rescheduleBooking(booking.id, f.player.id, f.slots[1].id);
  assert.equal(moved.slotId, f.slots[1].id);
  assert.equal(moved.rescheduleCount, 1);
  assert.equal(moved.movedFromCourtName, 'Pitch 1');
  assert.equal(moved.bookingCode, booking.bookingCode, 'the pass stays the same');

  const [oldSlot, newSlot] = await Promise.all([f.slots[0].id, f.slots[1].id].map((id) => prisma.slot.findUnique({ where: { id } })));
  assert.equal(oldSlot.status, 'AVAILABLE');
  assert.equal(newSlot.status, 'BOOKED');

  await rejects(rescheduleRepo.rescheduleBooking(booking.id, f.player.id, f.slots[2].id), 409, /rescheduled once/);
});

test('moves refuse taken times, other sports, other prices and multi-time bookings', async () => {
  const f = await setup([24 * 60, 25 * 60, 27 * 60]);
  const [mine] = await paidBooking(f, [f.slots[0]]);
  await paidBooking(f, [f.slots[1]]); // someone (here, the same player) holds 25 h
  const footballSlot = await addSlot(f.turf, f.football, 28 * 60);
  const pricey = await addSlot(f.turf, f.court, 29 * 60);
  await prisma.slot.update({ where: { id: pricey.id }, data: { price: 1500 } });

  await rejects(rescheduleRepo.rescheduleBooking(mine.id, f.player.id, f.slots[1].id), 409, /no longer available/);
  await rejects(rescheduleRepo.rescheduleBooking(mine.id, f.player.id, footballSlot.id), 409, /no longer available/);
  await rejects(rescheduleRepo.rescheduleBooking(mine.id, f.player.id, pricey.id), 409, /no longer available/);

  const two = await setup([30 * 60, 31 * 60, 33 * 60]);
  const [first] = await paidBooking(two, [two.slots[0], two.slots[1]]);
  await rejects(rescheduleRepo.rescheduleBooking(first.id, two.player.id, two.slots[2].id), 409, /more than one time/);
});
