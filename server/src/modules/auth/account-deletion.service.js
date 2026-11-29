import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import prisma from '../../core/config/db.js';
import * as bookingRepo from '../booking/booking.repo.js';

const getAccountDeleteBookingGraceMinutes = () => {
  const value = Number(process.env.ACCOUNT_DELETE_PENDING_BOOKING_GRACE_MINUTES || 30);
  return Number.isFinite(value) && value >= 1 && value <= 1440 ? value : 30;
};

/**
 * Deletes an account the way the platform always has: stale pending holds are cancelled
 * through the capacity locks, a payment still in progress blocks deletion, the owner's
 * turfs are switched off, and the user's personal details are anonymised (bookings stay
 * for the venues' records). Used by admins and by players deleting their own account.
 *
 * @param {string} targetId account to delete
 * @param {{ roles: string[], select: object, roleMessage?: string }} options roles that may be
 *   deleted this way, and the fields of the deleted account to return
 */
export const eraseAccount = async (targetId, { roles, select, roleMessage = 'Only player and owner accounts can be deleted.' }) => {
  const startedAt = new Date();
  const graceMinutes = getAccountDeleteBookingGraceMinutes();
  const staleBefore = new Date(startedAt.getTime() - graceMinutes * 60_000);
  const initialTarget = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true, role: true, email: true, deletedAt: true } });
  if (!initialTarget) { const error = new Error('Account not found.'); error.status = 404; throw error; }
  if (!roles.includes(initialTarget.role)) {
    const error = new Error(roleMessage); error.status = 400; throw error;
  }
  if (initialTarget.deletedAt) { const error = new Error('This account has already been deleted.'); error.status = 409; throw error; }

  // Expired pending holds are canceled through the existing capacity locks
  // before account PII is anonymized. Payment callbacks can then safely refund late captures.
  const staleGroups = await prisma.bookingGroup.findMany({
    where: { userId: targetId, bookingStatus: 'PENDING', createdAt: { lte: staleBefore } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const group of staleGroups) {
    await bookingRepo.cancelBookingGroup(group.id, `Pending hold exceeded ${graceMinutes} minutes before account deletion`, true);
  }

  const staleBookings = await prisma.booking.findMany({
    where: { userId: targetId, bookingGroupId: null, bookingStatus: 'PENDING', createdAt: { lte: staleBefore } },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
  });
  for (const booking of staleBookings) {
    await bookingRepo.cancelPendingBooking(booking.id, `Pending hold exceeded ${graceMinutes} minutes before account deletion`);
  }

  const deletedAt = new Date();
  const deletedEmail = `deleted+${targetId}@deleted.invalid`;
  const randomPassword = randomBytes(48).toString('hex');
  const passwordHash = await bcrypt.hash(randomPassword, 12);

  return await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${targetId} FOR UPDATE`;
    if (!locked.length) { const error = new Error('Account not found.'); error.status = 404; throw error; }
    const target = await tx.user.findUnique({ where: { id: targetId } });
    if (!roles.includes(target.role)) {
      const error = new Error(roleMessage); error.status = 400; throw error;
    }
    if (target.deletedAt) { const error = new Error('This account has already been deleted.'); error.status = 409; throw error; }

    const cutoff = new Date(Date.now() - graceMinutes * 60_000);
    const [pendingBooking, pendingGroup] = await Promise.all([
      tx.booking.findFirst({ where: { userId: targetId, bookingStatus: 'PENDING', createdAt: { gt: cutoff } }, select: { createdAt: true } }),
      tx.bookingGroup.findFirst({ where: { userId: targetId, bookingStatus: 'PENDING', createdAt: { gt: cutoff } }, select: { createdAt: true } }),
    ]);
    if (pendingBooking || pendingGroup) {
      const error = new Error(`This account has a pending booking created within the last ${graceMinutes} minutes. Cancel it or retry deletion after the grace period.`);
      error.status = 409;
      throw error;
    }

    const turfCount = await tx.turf.count({ where: { ownerId: targetId, status: { not: 'INACTIVE' } } });
    await tx.turf.updateMany({ where: { ownerId: targetId }, data: { status: 'INACTIVE' } });
    await tx.ownerApplication.updateMany({
      where: { email: target.email },
      data: {
        name: 'Deleted applicant', email: deletedEmail, phone: '', message: null, reviewNote: null,
        inviteTokenHash: null, inviteExpiresAt: null,
      },
    });
    const account = await tx.user.update({
      where: { id: targetId },
      data: {
        name: 'Deleted account', email: deletedEmail, phone: null, passwordHash,
        isActive: false, deletedAt, emailVerifiedAt: null, emailOtpHash: null,
        emailOtpExpiresAt: null, emailOtpAttempts: 0, emailOtpLastSentAt: null,
      },
      select,
    });
    return { account, deactivatedTurfs: turfCount };
  });
};
