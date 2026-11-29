import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.BOOKING_HOLD_DURATION_MINUTES = '5';

const [{ default: prisma }, bookingRepo, paymentRepo, refundService, capacityRepo] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/booking/booking.repo.js'),
  import('../src/modules/payment/payment.repo.js'),
  import('../src/modules/payment/refund.service.js'),
  import('../src/modules/booking/capacity-window.repo.js')
]);

const createdTurfIds = new Set();
const createdUserIds = new Set();
const futureWindow = (offsetMinutes = 0, durationMinutes = 60) => {
  const start = new Date(Date.now() + 24 * 60 * 60_000 + offsetMinutes * 60_000);
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  return { start, end };
};

const addLaterSlot = async (fixture, courtIndex = 0, offsetMinutes = 60) => {
  const court = fixture.courts[courtIndex];
  const start = new Date(fixture.start.getTime() + offsetMinutes * 60_000);
  const end = new Date(start.getTime() + 60 * 60_000);
  const resourceKey = court.sharedCourtGroupId
    ? `shared:${court.sharedCourtGroupId}`
    : `court:${court.id}`;
  const capacityWindow = await prisma.capacityWindow.create({
    data: { turfId: fixture.turf.id, resourceKey, startTimeUTC: start, endTimeUTC: end }
  });
  const slot = await prisma.slot.create({
    data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end }
  });
  return { capacityWindow, slot };
};

const setupFixture = async ({ shared = true, courtCount = 2, slotCount = courtCount, offsetMinutes = 0 } = {}) => {
  const user = await prisma.user.create({
    data: {
      name: 'Concurrency Test Owner',
      email: `concurrency-${crypto.randomUUID()}@example.test`,
      passwordHash: 'test-hash'
    }
  });
  createdUserIds.add(user.id);

  const turf = await prisma.turf.create({
    data: {
      ownerId: user.id,
      name: 'Concurrency Test Turf',
      location: 'Test location',
      facilities: [],
      images: []
    }
  });
  createdTurfIds.add(turf.id);

  const sharedCourtGroupId = shared ? crypto.randomUUID() : null;
  const courts = [];
  for (let index = 0; index < courtCount; index += 1) {
    courts.push(await prisma.court.create({
      data: {
        turfId: turf.id,
        sharedCourtGroupId,
        name: `Test Court ${index + 1}`,
        type: index === 1 ? 'FOOTBALL' : 'CRICKET',
        pricePerHour: 100,
        allowHalfCourtBooking: true,
        images: []
      }
    }));
  }

  const { start, end } = futureWindow(offsetMinutes);
  const resourceKey = sharedCourtGroupId ? `shared:${sharedCourtGroupId}` : `court:${courts[0].id}`;
  const capacityWindow = await prisma.capacityWindow.create({
    data: { turfId: turf.id, resourceKey, startTimeUTC: start, endTimeUTC: end }
  });
  const slots = [];
  for (let index = 0; index < slotCount; index += 1) {
    slots.push(await prisma.slot.create({
      data: {
        courtId: courts[index].id,
        capacityWindowId: capacityWindow.id,
        startTimeUTC: start,
        endTimeUTC: end
      }
    }));
  }

  return { user, turf, courts, slots, capacityWindow, start, end };
};

const offlineBooking = (fixture, courtIndex = 0, bookingType = 'FULL') => bookingRepo.createOfflineBookingTransaction(
  fixture.turf.id,
  fixture.courts[courtIndex].id,
  fixture.slots[courtIndex].id,
  'Test guest',
  '9876543210',
  bookingType
);

const pendingBooking = (fixture, courtIndex = 0) => bookingRepo.createPendingBookingTransaction(
  fixture.user.id,
  fixture.turf.id,
  fixture.courts[courtIndex].id,
  fixture.slots[courtIndex].id,
  'FULL'
);

const addPayment = (booking, provider = 'RAZORPAY') => paymentRepo.createPayment({
  bookingId: booking.id,
  razorpayOrderId: `order_${crypto.randomUUID()}`,
  amount: booking.totalAmount,
  currency: 'INR',
  platformFee: 3,
  ownerShare: booking.totalAmount - 3,
  provider,
  status: 'PENDING'
});

const activeUnits = async (capacityWindowId) => {
  const rows = await prisma.booking.findMany({
    where: {
      slot: { is: { capacityWindowId } },
      OR: [
        { bookingStatus: 'CONFIRMED' },
        { bookingStatus: 'PENDING', expiresAt: { gt: new Date() } }
      ]
    },
    select: { courtUnits: true }
  });
  return rows.reduce((sum, row) => sum + row.courtUnits, 0);
};

const withMockFetch = async (handler, callback) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = handler;
  try {
    return await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
};

after(async () => {
  for (const turfId of createdTurfIds) {
    await prisma.turf.delete({ where: { id: turfId } }).catch(() => {});
  }
  for (const userId of createdUserIds) {
    await prisma.user.delete({ where: { id: userId } }).catch(() => {});
  }
  await prisma.$disconnect();
});

test('two simultaneous full bookings cannot exceed shared capacity', async () => {
  const fixture = await setupFixture();
  const results = await Promise.allSettled([offlineBooking(fixture, 0), offlineBooking(fixture, 1)]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected')[0].reason.status, 409);
  assert.equal(await activeUnits(fixture.capacityWindow.id), 2);
});

test('two simultaneous half bookings can fill exactly the remaining half', async () => {
  const fixture = await setupFixture();
  await offlineBooking(fixture, 0, 'HALF');
  const results = await Promise.allSettled([offlineBooking(fixture, 0, 'HALF'), offlineBooking(fixture, 1, 'HALF')]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(results.filter((result) => result.status === 'rejected')[0].reason.status, 409);
  assert.equal(await activeUnits(fixture.capacityWindow.id), 2);
});

test('full and half requests racing for an empty window admit only one', async () => {
  const fixture = await setupFixture();
  const results = await Promise.allSettled([offlineBooking(fixture, 0, 'FULL'), offlineBooking(fixture, 1, 'HALF')]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  const units = await activeUnits(fixture.capacityWindow.id);
  assert.ok(units === 1 || units === 2);
});

test('requests through different shared courts lock the same capacity window', async () => {
  const fixture = await setupFixture();
  const results = await Promise.allSettled([offlineBooking(fixture, 0), offlineBooking(fixture, 1)]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.equal(await activeUnits(fixture.capacityWindow.id), 2);
});

test('a missing linked slot still shares the capacity window when added later', async () => {
  const fixture = await setupFixture({ slotCount: 1 });
  await offlineBooking(fixture, 0);
  const linkedSlot = await prisma.slot.create({
    data: {
      courtId: fixture.courts[1].id,
      capacityWindowId: fixture.capacityWindow.id,
      startTimeUTC: fixture.start,
      endTimeUTC: fixture.end
    }
  });
  fixture.slots.push(linkedSlot);
  await assert.rejects(offlineBooking(fixture, 1), (error) => error.status === 409);
  assert.equal(await activeUnits(fixture.capacityWindow.id), 2);
});

test('different exact intervals do not alias into one capacity window', async () => {
  const fixture = await setupFixture();
  const otherStart = new Date(fixture.start.getTime() + 60 * 60_000);
  const otherEnd = new Date(otherStart.getTime() + 60 * 60_000);
  const otherWindow = await capacityRepo.withCapacityTransaction((tx) => capacityRepo.ensureCapacityWindow(
    tx,
    { ...fixture.courts[1], sharedCourtGroupId: fixture.courts[1].sharedCourtGroupId },
    otherStart,
    otherEnd
  ));
  assert.notEqual(otherWindow.id, fixture.capacityWindow.id);
});

test('a linked slot with a mismatched interval fails closed under the shared window lock', async () => {
  const fixture = await setupFixture({ slotCount: 1 });
  const linkedSlot = await prisma.slot.create({
    data: {
      courtId: fixture.courts[1].id,
      capacityWindowId: fixture.capacityWindow.id,
      startTimeUTC: fixture.start,
      endTimeUTC: new Date(fixture.end.getTime() + 30 * 60_000)
    }
  });
  fixture.slots.push(linkedSlot);
  const results = await Promise.allSettled([offlineBooking(fixture, 0), offlineBooking(fixture, 1)]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 0);
  assert.ok(results.every((result) => result.status === 'rejected' && result.reason.status === 409));
  assert.equal(await activeUnits(fixture.capacityWindow.id), 0);
});

test('pending booking receives a five minute expiry and success before expiry confirms it', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  const duration = booking.expiresAt.getTime() - booking.createdAt.getTime();
  assert.ok(duration >= 299_000 && duration <= 301_000);
  const payment = await addPayment(booking);
  const result = await paymentRepo.markPaymentSuccess({
    bookingId: booking.id,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: 'pay_before_expiry'
  });
  assert.equal(result.booking.bookingStatus, 'CONFIRMED');
  assert.equal(result.payment.status, 'SUCCESS');
  assert.equal(result.refund, null);
});

test('payment success after expiry leaves booking cancelled and queues one refund', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  const payment = await addPayment(booking);
  await prisma.booking.update({ where: { id: booking.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const result = await paymentRepo.markPaymentSuccess({
    bookingId: booking.id,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: 'pay_after_expiry'
  });
  assert.equal(result.booking.bookingStatus, 'CANCELLED');
  assert.equal(result.payment.status, 'SUCCESS');
  assert.equal(result.refund.status, 'PENDING');
  assert.equal(await prisma.refund.count({ where: { paymentId: payment.id } }), 1);
  assert.equal(await activeUnits(fixture.capacityWindow.id), 0);
});

test('payment success after cancellation queues refund without reconfirming', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  const payment = await addPayment(booking);
  await bookingRepo.cancelPendingBooking(booking.id, 'User cancelled');
  const result = await paymentRepo.markPaymentSuccess({
    bookingId: booking.id,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: 'pay_after_cancel'
  });
  assert.equal(result.booking.bookingStatus, 'CANCELLED');
  assert.equal(result.payment.status, 'SUCCESS');
  assert.equal(result.refund.status, 'PENDING');
});

test('duplicate payment-success callbacks are idempotent', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  const payment = await addPayment(booking);
  const args = { bookingId: booking.id, razorpayOrderId: payment.razorpayOrderId, razorpayPaymentId: 'pay_duplicate' };
  const first = await paymentRepo.markPaymentSuccess(args);
  const second = await paymentRepo.markPaymentSuccess(args);
  assert.equal(first.booking.bookingStatus, 'CONFIRMED');
  assert.equal(second.booking.bookingStatus, 'CONFIRMED');
  assert.equal(await prisma.refund.count({ where: { paymentId: payment.id } }), 0);
});

test('expiry racing with payment success never revives an expired booking', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  const payment = await addPayment(booking);
  await prisma.booking.update({ where: { id: booking.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await Promise.all([
    bookingRepo.cancelPendingBooking(booking.id, 'Payment hold expired'),
    paymentRepo.markPaymentSuccess({
      bookingId: booking.id,
      razorpayOrderId: payment.razorpayOrderId,
      razorpayPaymentId: 'pay_expiry_race'
    })
  ]);
  const finalBooking = await prisma.booking.findUnique({ where: { id: booking.id } });
  assert.equal(finalBooking.bookingStatus, 'CANCELLED');
  assert.equal(await activeUnits(fixture.capacityWindow.id), 0);
  assert.equal(await prisma.refund.count({ where: { paymentId: payment.id } }), 1);
});

test('a new booking can claim capacity after an old hold expires', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  await prisma.booking.update({ where: { id: booking.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  const replacement = await offlineBooking(fixture, 1, 'FULL');
  assert.equal(replacement.bookingStatus, 'CONFIRMED');
  assert.equal(await activeUnits(fixture.capacityWindow.id), 2);
});

test('payment failure racing with booking creation releases capacity transactionally', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  const payment = await addPayment(booking);
  const result = await Promise.allSettled([
    paymentRepo.markPaymentFailed({
      bookingId: booking.id,
      razorpayOrderId: payment.razorpayOrderId,
      failureReason: 'provider failure'
    }),
    offlineBooking(fixture, 1, 'FULL')
  ]);
  const confirmedNewBooking = result.find((item) => item.status === 'fulfilled' && item.value?.bookingStatus === 'CONFIRMED');
  if (!confirmedNewBooking) await offlineBooking(fixture, 1, 'FULL');
  assert.equal(await activeUnits(fixture.capacityWindow.id), 2);
  assert.equal((await prisma.booking.findUnique({ where: { id: booking.id } })).bookingStatus, 'CANCELLED');
});

test('owner block races with booking creation without overwriting active capacity', async () => {
  const fixture = await setupFixture();
  const blocking = prisma.$transaction(async (tx) => {
    await capacityRepo.lockCapacityWindow(tx, fixture.capacityWindow.id);
    if (await capacityRepo.sumActiveUnits(tx, fixture.capacityWindow.id) > 0) {
      const error = new Error('Cannot block a slot with an active booking');
      error.status = 409;
      throw error;
    }
    await tx.slot.updateMany({ where: { capacityWindowId: fixture.capacityWindow.id }, data: { status: 'BLOCKED' } });
  });
  const results = await Promise.allSettled([blocking, offlineBooking(fixture, 0, 'FULL')]);
  assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
  assert.ok((await activeUnits(fixture.capacityWindow.id)) === 0 || (await activeUnits(fixture.capacityWindow.id)) === 2);
});

test('capacity writes roll back together after an injected transaction failure', async () => {
  const fixture = await setupFixture();
  await assert.rejects(capacityRepo.withCapacityTransaction(async (tx) => {
    await capacityRepo.lockCapacityWindow(tx, fixture.capacityWindow.id);
    await tx.booking.create({
      data: {
        turfId: fixture.turf.id,
        courtId: fixture.courts[0].id,
        slotId: fixture.slots[0].id,
        totalAmount: 100,
        bookingStatus: 'CONFIRMED',
        paymentStatus: 'SUCCESS',
        courtUnits: 2
      }
    });
    await tx.slot.updateMany({ where: { capacityWindowId: fixture.capacityWindow.id }, data: { status: 'BOOKED' } });
    throw new Error('injected failure');
  }), /injected failure/);
  assert.equal(await prisma.booking.count({ where: { slotId: { in: fixture.slots.map((slot) => slot.id) } } }), 0);
  assert.ok((await prisma.slot.findMany({ where: { capacityWindowId: fixture.capacityWindow.id } })).every((slot) => slot.status === 'AVAILABLE'));
});

test('transient P2034 errors retry a transaction a bounded number of times', async () => {
  let attempts = 0;
  const result = await capacityRepo.withCapacityTransaction(async () => {
    attempts += 1;
    if (attempts < 3) throw Object.assign(new Error('transient conflict'), { code: 'P2034' });
    return 'committed';
  }, 3);
  assert.equal(result, 'committed');
  assert.equal(attempts, 3);
});

test('refund timeout is reconciled before any retry can create a duplicate', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  const payment = await addPayment(booking);
  await prisma.booking.update({ where: { id: booking.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await paymentRepo.markPaymentSuccess({
    bookingId: booking.id,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: 'pay_refund_timeout'
  });
  // Keep every other refund out of this worker run. (Marking them FAILED no longer does:
  // the worker re-checks provider-confirmed failures with Razorpay.)
  await prisma.refund.updateMany({
    where: { paymentId: { not: payment.id } },
    data: { nextAttemptAt: new Date(Date.now() + 24 * 60 * 60_000) }
  });

  let listCalls = 0;
  let postCalls = 0;
  process.env.RAZORPAY_KEY_ID = 'test-key';
  process.env.RAZORPAY_KEY_SECRET = 'test-secret';
  await withMockFetch(async (url, options = {}) => {
    if (String(url).includes('/refunds?')) {
      listCalls += 1;
      const receipt = new URL(String(url)).searchParams.get('count');
      assert.equal(receipt, '100');
      if (listCalls === 1) return Response.json({ items: [] });
      const refund = await prisma.refund.findUnique({ where: { paymentId: payment.id } });
      return Response.json({ items: [{ id: 'rfnd_timeout', receipt: refund.id, status: 'processed', created_at: Math.floor(Date.now() / 1000) }] });
    }
    if (options.method === 'POST') {
      postCalls += 1;
      assert.ok(options.headers['X-Refund-Idempotency']);
      throw new TypeError('socket timeout after provider accepted request');
    }
    throw new Error(`Unexpected provider request ${url}`);
  }, async () => refundService.processDueRefunds());

  const refund = await prisma.refund.findUnique({ where: { paymentId: payment.id } });
  assert.equal(postCalls, 1);
  assert.equal(refund.status, 'PROCESSED');
  assert.equal(refund.providerRefundId, 'rfnd_timeout');
  assert.ok(refund.processedAt);
});

test('concurrent refund worker executions claim one job and issue one refund request', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  const payment = await addPayment(booking);
  await prisma.booking.update({ where: { id: booking.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await paymentRepo.markPaymentSuccess({
    bookingId: booking.id,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: 'pay_duplicate_refund_worker'
  });
  // Keep every other refund out of this worker run. (Marking them FAILED no longer does:
  // the worker re-checks provider-confirmed failures with Razorpay.)
  await prisma.refund.updateMany({
    where: { paymentId: { not: payment.id } },
    data: { nextAttemptAt: new Date(Date.now() + 24 * 60 * 60_000) }
  });

  let postCalls = 0;
  process.env.RAZORPAY_KEY_ID = 'test-key';
  process.env.RAZORPAY_KEY_SECRET = 'test-secret';
  await withMockFetch(async (url, options = {}) => {
    if (String(url).includes('/refunds?')) {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return Response.json({ items: [] });
    }
    if (options.method === 'POST') {
      postCalls += 1;
      return Response.json({
        id: 'rfnd_duplicate_worker',
        receipt: JSON.parse(options.body).receipt,
        status: 'pending',
        created_at: Math.floor(Date.now() / 1000)
      });
    }
    throw new Error(`Unexpected provider request ${url}`);
  }, async () => Promise.all([refundService.processDueRefunds(), refundService.processDueRefunds()]));

  assert.equal(postCalls, 1);
  const refund = await prisma.refund.findUnique({ where: { paymentId: payment.id } });
  assert.equal(refund.providerRefundId, 'rfnd_duplicate_worker');
  assert.equal(refund.status, 'PENDING');
});

test('a multi-slot booking group reserves all selected times and confirms them with one payment', async () => {
  const fixture = await setupFixture({ shared: false, courtCount: 1, slotCount: 1 });
  const later = await addLaterSlot(fixture);
  const group = await bookingRepo.createPendingBookingGroupTransaction(fixture.user.id, fixture.turf.id, [
    { courtId: fixture.courts[0].id, slotId: fixture.slots[0].id, bookingType: 'FULL' },
    { courtId: fixture.courts[0].id, slotId: later.slot.id, bookingType: 'FULL' }
  ]);

  assert.equal(group.bookings.length, 2);
  assert.ok(group.bookings.every((booking) => booking.bookingGroupId === group.id && booking.bookingStatus === 'PENDING'));
  // One entry pass for the whole booking: a single 6-digit code shared by every slot.
  assert.match(group.bookings[0].bookingCode, /^\d{6}$/);
  assert.equal(new Set(group.bookings.map((booking) => booking.bookingCode)).size, 1);
  assert.equal(group.totalAmount, 200);
  assert.equal(await activeUnits(fixture.capacityWindow.id), 2);
  assert.equal(await activeUnits(later.capacityWindow.id), 2);

  const payment = await paymentRepo.createPayment({
    bookingGroupId: group.id,
    razorpayOrderId: `order_${crypto.randomUUID()}`,
    amount: group.totalAmount,
    currency: 'INR',
    platformFee: 6,
    ownerShare: group.totalAmount - 6,
    provider: 'RAZORPAY',
    status: 'PENDING'
  });
  const result = await paymentRepo.markPaymentSuccess({
    bookingGroupId: group.id,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: 'pay_booking_group'
  });

  assert.equal(result.bookingGroup.bookingStatus, 'CONFIRMED');
  assert.equal(result.bookingGroup.paymentStatus, 'SUCCESS');
  assert.ok(result.bookingGroup.bookings.every((booking) => booking.bookingStatus === 'CONFIRMED'));
  assert.equal(result.refund, null);
});

test('a conflict on one selected time rolls back the entire multi-slot group', async () => {
  const fixture = await setupFixture({ shared: false, courtCount: 1, slotCount: 1 });
  const later = await addLaterSlot(fixture);
  await offlineBooking(fixture);

  await assert.rejects(bookingRepo.createPendingBookingGroupTransaction(fixture.user.id, fixture.turf.id, [
    { courtId: fixture.courts[0].id, slotId: fixture.slots[0].id, bookingType: 'FULL' },
    { courtId: fixture.courts[0].id, slotId: later.slot.id, bookingType: 'FULL' }
  ]), (error) => error.status === 409);

  assert.equal(await prisma.bookingGroup.count({ where: { userId: fixture.user.id } }), 0);
  assert.equal(await prisma.booking.count({ where: { slotId: later.slot.id } }), 0);
  assert.equal((await prisma.slot.findUnique({ where: { id: later.slot.id } })).status, 'AVAILABLE');
});

test('provider refund failure is retried and only confirmed processed status is success', async () => {
  const fixture = await setupFixture();
  const booking = await pendingBooking(fixture);
  const payment = await addPayment(booking);
  await prisma.booking.update({ where: { id: booking.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  await paymentRepo.markPaymentSuccess({
    bookingId: booking.id,
    razorpayOrderId: payment.razorpayOrderId,
    razorpayPaymentId: 'pay_refund_recovery'
  });
  // Keep every other refund out of this worker run. (Marking them FAILED no longer does:
  // the worker re-checks provider-confirmed failures with Razorpay.)
  await prisma.refund.updateMany({
    where: { paymentId: { not: payment.id } },
    data: { nextAttemptAt: new Date(Date.now() + 24 * 60 * 60_000) }
  });

  let postCalls = 0;
  process.env.RAZORPAY_KEY_ID = 'test-key';
  process.env.RAZORPAY_KEY_SECRET = 'test-secret';
  await withMockFetch(async (url, options = {}) => {
    if (String(url).includes('/refunds?')) return Response.json({ items: [] });
    if (options.method === 'POST') {
      postCalls += 1;
      if (postCalls === 1) return Response.json({ error: { description: 'temporary provider error' } }, { status: 503 });
      return Response.json({ id: 'rfnd_recovered', receipt: JSON.parse(options.body).receipt, status: 'pending', created_at: Math.floor(Date.now() / 1000) });
    }
    throw new Error(`Unexpected provider request ${url}`);
  }, async () => {
    await refundService.processDueRefunds();
    let refund = await prisma.refund.findUnique({ where: { paymentId: payment.id } });
    assert.equal(refund.status, 'PENDING');
    await prisma.refund.update({ where: { id: refund.id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
    await refundService.processDueRefunds();
  });

  let refund = await prisma.refund.findUnique({ where: { paymentId: payment.id } });
  assert.equal(postCalls, 2);
  assert.equal(refund.status, 'PENDING');
  assert.equal(refund.processedAt, null);

  await prisma.refund.update({ where: { id: refund.id }, data: { nextAttemptAt: new Date(Date.now() - 1000) } });
  await withMockFetch(async (url) => {
    if (!String(url).includes('/refunds?')) throw new Error(`Unexpected provider request ${url}`);
    return Response.json({ items: [{ id: 'rfnd_recovered', receipt: refund.id, status: 'processed', created_at: Math.floor(Date.now() / 1000) }] });
  }, async () => refundService.processDueRefunds());
  refund = await prisma.refund.findUnique({ where: { paymentId: payment.id } });
  assert.equal(refund.status, 'PROCESSED');
  assert.ok(refund.processedAt);
});
