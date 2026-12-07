import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { after, test as nodeTest } from 'node:test';

const test = (name, fn) => nodeTest(name, {
  skip: !process.env.TEST_DATABASE_URL && 'Set TEST_DATABASE_URL to an isolated PostgreSQL database to run integration tests'
}, fn);

if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

const [{ default: prisma }, admin, settings, window] = await Promise.all([
  import('../src/core/config/db.js'),
  import('../src/modules/admin/admin.service.js'),
  import('../src/core/config/platform-settings.js'),
  import('../src/core/utils/booking-window.js'),
]);

const createdUserIds = new Set();
const createdTurfIds = new Set();
after(async () => {
  // Skipped without a test database: never clear a developer's own platform settings.
  if (!process.env.TEST_DATABASE_URL) { await prisma.$disconnect(); return; }
  await prisma.adminAction.deleteMany({ where: { actorId: { in: [...createdUserIds] } } });
  await prisma.platformSetting.deleteMany({});
  settings.applyPlatformSettings({ bookingWindowDays: null, playerCancelCutoffMinutes: null, platformCommissionPercent: null });
  await prisma.turf.deleteMany({ where: { id: { in: [...createdTurfIds] } } });
  await prisma.user.deleteMany({ where: { id: { in: [...createdUserIds] } } });
  await prisma.$disconnect();
});

const person = async (role = 'USER', label = role.toLowerCase()) => {
  const user = await prisma.user.create({ data: { name: `Admin test ${label}`, email: `${label}-${crypto.randomUUID()}@example.test`, passwordHash: 'x', role } });
  createdUserIds.add(user.id);
  return user;
};
const lastLog = (actorId) => prisma.adminAction.findFirst({ where: { actorId }, orderBy: { createdAt: 'desc' } });

test('platform settings: checked, saved, used at once, logged, and reset to the default', async () => {
  const boss = await person('SUPER_ADMIN', 'boss');
  await assert.rejects(admin.updateSettings(boss.id, {}), /Nothing to change/);
  await assert.rejects(admin.updateSettings(boss.id, { bookingWindowDays: 0 }), /between 1 and 30/);
  await assert.rejects(admin.updateSettings(boss.id, { bookingWindowDays: 2.5 }), /whole number/);
  await assert.rejects(admin.updateSettings(boss.id, { nope: 3 }), /Unknown setting/);

  const now = new Date('2026-11-26T04:30:00Z'); // Thu 10:00 IST
  assert.equal(window.withinBookingWindow('2026-12-04T04:30:00Z', now), false, 'day 9 is outside the default week');
  const result = await admin.updateSettings(boss.id, { bookingWindowDays: 14, platformCommissionPercent: 2.5 });
  assert.equal(result.find((s) => s.key === 'bookingWindowDays').value, 14);
  assert.equal(window.withinBookingWindow('2026-12-04T04:30:00Z', now), true, 'the new window applies straight away');
  assert.equal(window.bookingWindowMessage(), 'Slots can be booked up to 14 days ahead.');

  const log = await lastLog(boss.id);
  assert.equal(log.targetType, 'SETTINGS');
  assert.match(log.summary, /Booking window: 7 → 14 days/);

  settings.applyPlatformSettings({ bookingWindowDays: null, platformCommissionPercent: null });
  await settings.loadPlatformSettings();
  assert.equal(settings.getPlatformSetting('bookingWindowDays'), 14, 'other server processes pick it up from the database');

  await admin.updateSettings(boss.id, { bookingWindowDays: null, platformCommissionPercent: null });
  assert.equal(settings.getPlatformSetting('bookingWindowDays'), 7);
  assert.equal(await prisma.platformSetting.count({ where: { key: 'bookingWindowDays' } }), 0);
});

test('accounts: suspend players too, but never yourself or a super admin; temporary passwords work and are not logged', async () => {
  const boss = await person('SUPER_ADMIN', 'boss2');
  const other = await person('SUPER_ADMIN', 'other-boss');
  const player = await person('USER', 'player');

  const suspended = await admin.setAccountStatus(boss.id, player.id, false);
  assert.equal(suspended.isActive, false);
  assert.equal((await lastLog(boss.id)).action, 'ACCOUNT_SUSPENDED');
  await assert.rejects(admin.setAccountStatus(boss.id, boss.id, false), /your own account/);
  await assert.rejects(admin.setAccountStatus(boss.id, other.id, false), /Super admin accounts/);

  const { temporaryPassword } = await admin.resetPassword(boss.id, player.id);
  assert.equal(temporaryPassword.length, 12);
  const stored = await prisma.user.findUnique({ where: { id: player.id }, select: { passwordHash: true } });
  assert.ok(await bcrypt.compare(temporaryPassword, stored.passwordHash));
  const log = await lastLog(boss.id);
  assert.equal(log.action, 'PASSWORD_RESET');
  assert.ok(!JSON.stringify(log).includes(temporaryPassword), 'the password never reaches the log');
});

test('roles: players become owners or staff; an owner with venues stays an owner', async () => {
  const boss = await person('SUPER_ADMIN', 'boss3');
  const player = await person('USER', 'future-owner');
  assert.equal((await admin.changeRole(boss.id, player.id, 'OWNER')).role, 'OWNER');
  const turf = await prisma.turf.create({ data: { ownerId: player.id, name: 'Role Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  await assert.rejects(admin.changeRole(boss.id, player.id, 'USER'), /still owns a venue/);
  await assert.rejects(admin.changeRole(boss.id, player.id, 'SUPER_ADMIN'), /Role must be/);
});

test('venues: hide, reopen and pause courts through the owner rules; venues without slots show up as needing attention', async () => {
  const boss = await person('SUPER_ADMIN', 'boss4');
  const owner = await person('OWNER', 'venue-owner');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Admin Venue', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'CRICKET', pricePerHour: 100, images: [] } });

  const noSlots = await admin.listTurfs({ status: 'NO_SLOTS', search: 'Admin Venue' });
  assert.ok(noSlots.items.some((t) => t.id === turf.id));

  await admin.setTurfStatus(boss.id, turf.id, 'MAINTENANCE');
  assert.equal((await prisma.turf.findUnique({ where: { id: turf.id } })).status, 'MAINTENANCE');
  assert.match((await lastLog(boss.id)).summary, /Admin Venue put under maintenance/);
  await assert.rejects(admin.setTurfStatus(boss.id, turf.id, 'GONE'), /Status must be/);

  await admin.setCourtStatus(boss.id, court.id, 'INACTIVE');
  assert.equal((await prisma.court.findUnique({ where: { id: court.id } })).status, 'INACTIVE');

  const detail = await admin.getTurf(turf.id);
  assert.equal(detail.owner.id, owner.id);
  assert.equal(detail.courts[0].lastSlotAt, null);
  assert.equal(detail.activity.length, 2, 'the venue shows what admins changed on it');

  const overview = await admin.getOverview();
  assert.ok(overview.attention.venuesWithoutSlots >= 0);
  assert.equal(overview.trend.length, 30);
});

test('refunds: a stuck refund gets fresh attempts; a failed one can be marked as paid by hand', async () => {
  const boss = await person('SUPER_ADMIN', 'boss5');
  const player = await person('USER', 'refund-player');
  const owner = await person('OWNER', 'refund-owner');
  const turf = await prisma.turf.create({ data: { ownerId: owner.id, name: 'Refund Turf', location: 'Test', facilities: [], images: [] } });
  createdTurfIds.add(turf.id);
  const court = await prisma.court.create({ data: { turfId: turf.id, name: 'Main', type: 'CRICKET', pricePerHour: 100, images: [] } });
  const start = new Date(Date.now() + 48 * 3_600_000);
  const end = new Date(start.getTime() + 3_600_000);
  const capacityWindow = await prisma.capacityWindow.create({ data: { turfId: turf.id, resourceKey: `court:${court.id}`, startTimeUTC: start, endTimeUTC: end } });
  const slot = await prisma.slot.create({ data: { courtId: court.id, capacityWindowId: capacityWindow.id, startTimeUTC: start, endTimeUTC: end } });
  const booking = await prisma.booking.create({ data: { userId: player.id, turfId: turf.id, courtId: court.id, slotId: slot.id, totalAmount: 100, bookingStatus: 'CANCELLED', paymentStatus: 'SUCCESS' } });
  const payment = await prisma.payment.create({ data: { bookingId: booking.id, razorpayOrderId: `order_${crypto.randomUUID()}`, razorpayPaymentId: `pay_${crypto.randomUUID()}`, amount: 100, platformFee: 3, ownerShare: 97, status: 'SUCCESS' } });
  const refund = await prisma.refund.create({ data: { paymentId: payment.id, idempotencyKey: crypto.randomUUID(), amountPaise: 10000, status: 'RECONCILIATION_REQUIRED', attemptCount: 9, nextAttemptAt: new Date(Date.now() + 3_600_000) } });

  await admin.recheckRefund(boss.id, refund.id);
  const rechecked = await prisma.refund.findUnique({ where: { id: refund.id } });
  assert.equal(rechecked.status, 'PENDING');
  assert.equal(rechecked.attemptCount, 0);
  assert.ok(rechecked.nextAttemptAt <= new Date());

  await assert.rejects(admin.settleRefund(boss.id, refund.id, 'UPI'), /Only failed refunds/);
  await prisma.refund.update({ where: { id: refund.id }, data: { status: 'FAILED' } });
  await assert.rejects(admin.settleRefund(boss.id, refund.id, ''), /Say how the refund was paid/);
  await admin.settleRefund(boss.id, refund.id, 'UPI to player, ref 1234');
  assert.equal((await prisma.refund.findUnique({ where: { id: refund.id } })).status, 'PROCESSED');
  assert.deepEqual((await lastLog(boss.id)).details, { note: 'UPI to player, ref 1234' });
  await assert.rejects(admin.recheckRefund(boss.id, refund.id), /already complete/);

  const attention = await admin.listPayments({ status: 'REFUND_ATTENTION' });
  assert.ok(!attention.items.some((p) => p.id === payment.id));
});
