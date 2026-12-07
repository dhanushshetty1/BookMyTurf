// Push notifications: what each booking event says and to whom, and how Expo's answers are read.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bookingPushes } from '../src/core/services/push-messages.js';
import { isExpoPushToken, sendPush } from '../src/core/services/push.service.js';

// Sat 12 Dec 2026, 6:00 PM IST = 12:30 UTC.
const booking = (over = {}) => ({
  userId: 'player-1', bookingCode: 'ABC123', paymentStatus: 'SUCCESS', isOffline: false,
  turf: { name: 'Shetty Turf', ownerId: 'owner-1' }, court: { name: 'Court 1' },
  slot: { startTimeUTC: '2026-12-12T12:30:00.000Z' }, ...over,
});

test('a confirmed online booking tells the player and the owner', () => {
  const pushes = bookingPushes({ type: 'BOOKING_CONFIRMED', bookings: [booking()] });
  assert.deepEqual(pushes.map((p) => [p.audience, p.userId, p.title]), [
    ['player', 'player-1', "You're booked"],
    ['owner', 'owner-1', 'New booking at Shetty Turf'],
  ]);
  assert.equal(pushes[0].body, 'Shetty Turf · Court 1 · Sat, 12 Dec, 6:00 PM. Your entry pass is in Bookings.');
  assert.equal(pushes[1].body, 'Court 1 · Sat, 12 Dec, 6:00 PM');
  assert.deepEqual(pushes[1].data, { path: '/owner', params: { section: 'bookings', code: 'ABC123' } });
  assert.deepEqual(pushes[0].data, { path: '/account' });
});

test('several slots read from the earliest one', () => {
  const later = booking({ slot: { startTimeUTC: '2026-12-12T13:30:00.000Z' } });
  const [player] = bookingPushes({ type: 'BOOKING_CONFIRMED', bookings: [later, booking()] });
  assert.match(player.body, /Sat, 12 Dec, 6:00 PM \(2 slots\)/);
});

test('walk-ins push nothing (no player account, and the owner made them)', () => {
  assert.deepEqual(bookingPushes({ type: 'BOOKING_CONFIRMED', bookings: [booking({ userId: null, isOffline: true })] }), []);
});

test('cancellations push only when the venue or TurfArena called off a paid game', () => {
  const titles = (cancelledBy, over) => bookingPushes({ type: 'BOOKING_CANCELLED', bookings: [booking(over)], cancelledBy }).map((p) => p.body);
  assert.match(titles('VENUE')[0], /^Shetty Turf cancelled your game on Sat, 12 Dec, 6:00 PM/);
  assert.match(titles('ADMIN')[0], /^TurfArena cancelled your game at Shetty Turf/);
  assert.deepEqual(titles('PLAYER'), []);
  assert.deepEqual(titles('SYSTEM'), []);
  assert.deepEqual(titles(undefined), []);
  assert.deepEqual(titles('VENUE', { paymentStatus: 'PENDING' }), []);
});

test('refunds and late payments tell the player, with money in Rs', () => {
  assert.equal(bookingPushes({ type: 'REFUND_PROCESSED', bookings: [booking()], amount: 1200 })[0].body,
    'Rs 1,200 for your game at Shetty Turf is on its way to your account. Track it in Bookings.');
  assert.equal(bookingPushes({ type: 'REFUND_FAILED', bookings: [booking()], amount: 900.5 })[0].title, 'Refund held up');
  assert.equal(bookingPushes({ type: 'PAYMENT_SUCCEEDED', bookings: [booking()], bookingConfirmed: false })[0].title, 'Payment received, slot not booked');
  assert.deepEqual(bookingPushes({ type: 'PAYMENT_SUCCEEDED', bookings: [booking()], bookingConfirmed: true }), []);
  assert.deepEqual(bookingPushes({ type: 'PAYMENT_FAILED', bookings: [booking()] }), []);
  assert.deepEqual(bookingPushes({ type: 'BOOKING_RESCHEDULED', bookings: [booking()] }), []);
});

test('only Expo push tokens are accepted', () => {
  assert.equal(isExpoPushToken('ExponentPushToken[abc_DEF-123]'), true);
  assert.equal(isExpoPushToken('ExpoPushToken[abc]'), true);
  assert.equal(isExpoPushToken('abc'), false);
  assert.equal(isExpoPushToken('ExponentPushToken[a b]'), false);
});

test('sendPush batches by 100, returns unregistered phones, and throws when Expo refuses', async () => {
  const tokens = Array.from({ length: 150 }, (_, i) => `ExponentPushToken[t${i}]`);
  const calls = [];
  const fetchImpl = async (url, init) => {
    const messages = JSON.parse(init.body);
    calls.push(messages);
    return { ok: true, json: async () => ({ data: messages.map((m) => (m.to === 'ExponentPushToken[t120]' ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: 'r' })) }) };
  };
  const gone = await sendPush(tokens, { title: 'T', body: 'B', data: { path: '/account' } }, { fetchImpl });
  assert.deepEqual(calls.map((c) => c.length), [100, 50]);
  assert.equal(calls[0][0].channelId, 'booking-updates');
  assert.deepEqual(gone, ['ExponentPushToken[t120]']);

  const refused = async () => ({ ok: false, status: 429, json: async () => ({ errors: [{ message: 'Too many requests' }] }) });
  await assert.rejects(sendPush(['ExponentPushToken[x]'], { title: 'T', body: 'B' }, { fetchImpl: refused }), /Too many requests/);
});
