import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import prisma from '../../core/config/db.js';
import { httpError } from '../../core/utils/http-error.js';
import { endOfIstDay } from '../../core/utils/booking-window.js';
import {
  applyPlatformSettings, describePlatformSettings, PLATFORM_SETTINGS, settingProblem, settingValueText,
} from '../../core/config/platform-settings.js';
import * as bookingService from '../booking/booking.service.js';
import * as turfService from '../turf/turf.service.js';
import * as refundRepo from '../payment/refund.repo.js';
import { eraseAccount } from '../auth/account-deletion.service.js';
import { sendResetCodeFor } from '../auth/password-reset.service.js';
import { pageOptions, paginated } from '../../core/utils/paging.js';
import { actorFor, recordAdminAction, withAdminLog } from './admin-activity.js';

const DAY_MS = 86_400_000;
const TREND_DAYS = 30;

const accountSelect = {
  id: true, name: true, email: true, phone: true, role: true,
  isActive: true, deletedAt: true, createdAt: true,
  _count: { select: { turfs: true, bookings: true } },
};

/** "YYYY-MM-DD" of an instant in India. */
const istDay = (date) => new Date(date.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** Active venues where no court has a slot still to come: players can't book them. */
const noSlotsWhere = (now) => ({ status: 'ACTIVE', courts: { none: { slots: { some: { startTimeUTC: { gt: now } } } } } });

/** Refunds Razorpay could not complete, waiting for an admin. */
const REFUND_ATTENTION = ['FAILED', 'RECONCILIATION_REQUIRED'];

// ---------------------------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------------------------

/**
 * The admin home: what needs attention, today's numbers (games by game date, India time),
 * a 30-day trend of confirmed bookings by the day they were made, and all-time totals.
 */
export const getOverview = async (now = new Date()) => {
  const dayEnd = endOfIstDay(now);
  const dayStart = new Date(dayEnd.getTime() - DAY_MS);
  const trendStart = new Date(dayEnd.getTime() - TREND_DAYS * DAY_MS);
  const confirmed = { bookingStatus: 'CONFIRMED' };

  const [
    ownerRequests, refundsNeedingHelp, venuesWithoutSlots, suspendedAccounts,
    todayGames, bookingsMadeToday, newPlayersToday,
    players, owners, admins, venues, activeVenues, allBookings, gmv, platformFees, platformFees30, refunded,
    trendRows,
  ] = await Promise.all([
    prisma.ownerApplication.count({ where: { status: 'PENDING' } }),
    prisma.refund.count({ where: { status: { in: REFUND_ATTENTION } } }),
    prisma.turf.count({ where: noSlotsWhere(now) }),
    prisma.user.count({ where: { isActive: false, deletedAt: null } }),
    prisma.booking.aggregate({ where: { ...confirmed, slot: { startTimeUTC: { gte: dayStart, lt: dayEnd } } }, _count: true, _sum: { totalAmount: true } }),
    prisma.booking.count({ where: { ...confirmed, createdAt: { gte: dayStart, lt: dayEnd } } }),
    prisma.user.count({ where: { role: 'USER', createdAt: { gte: dayStart, lt: dayEnd } } }),
    prisma.user.count({ where: { role: 'USER', deletedAt: null } }),
    prisma.user.count({ where: { role: 'OWNER', deletedAt: null } }),
    prisma.user.count({ where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, deletedAt: null } }),
    prisma.turf.count(),
    prisma.turf.count({ where: { status: 'ACTIVE' } }),
    prisma.booking.count({ where: confirmed }),
    prisma.booking.aggregate({ where: confirmed, _sum: { totalAmount: true } }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS' }, _sum: { platformFee: true, amount: true }, _count: true }),
    prisma.payment.aggregate({ where: { status: 'SUCCESS', createdAt: { gte: trendStart } }, _sum: { platformFee: true } }),
    prisma.refund.aggregate({ where: { status: 'PROCESSED' }, _sum: { amountPaise: true }, _count: true }),
    prisma.$queryRaw`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
             count(*)::int AS bookings,
             coalesce(sum("totalAmount"), 0)::float AS amount
      FROM "Booking"
      WHERE "bookingStatus" = 'CONFIRMED' AND "createdAt" >= ${trendStart} AND "createdAt" < ${dayEnd}
      GROUP BY day`,
  ]);

  const byDay = new Map(trendRows.map((row) => [row.day, row]));
  const trend = Array.from({ length: TREND_DAYS }, (_, i) => {
    const day = istDay(new Date(trendStart.getTime() + i * DAY_MS));
    const row = byDay.get(day);
    return { day, bookings: row?.bookings || 0, amount: row?.amount || 0 };
  });

  return {
    date: istDay(now),
    attention: { ownerRequests, refundsNeedingHelp, venuesWithoutSlots, suspendedAccounts },
    today: {
      games: todayGames._count,
      gameValue: todayGames._sum.totalAmount || 0,
      bookingsMade: bookingsMadeToday,
      newPlayers: newPlayersToday,
    },
    trend,
    totals: {
      players, owners, admins, venues, activeVenues,
      bookings: allBookings,
      bookingValue: gmv._sum.totalAmount || 0,
      onlinePayments: platformFees._sum.amount || 0,
      platformFees: platformFees._sum.platformFee || 0,
      platformFees30Days: platformFees30._sum.platformFee || 0,
      refunds: refunded._count,
      refundedAmount: (refunded._sum.amountPaise || 0) / 100,
    },
  };
};

// ---------------------------------------------------------------------------------------------
// Lists and detail views
// ---------------------------------------------------------------------------------------------

export const listAccounts = async ({ search = '', role = '', status = '', page = 1, pageSize = 25 }) => {
  const paging = pageOptions({ page, pageSize });
  const where = {};
  if (status === 'deleted') where.deletedAt = { not: null };
  else if (status === 'active' || status === 'inactive') where.deletedAt = null;
  if (['USER', 'OWNER', 'ADMIN', 'SUPER_ADMIN'].includes(role)) where.role = role;
  if (role === 'STAFF') where.role = { in: ['ADMIN', 'SUPER_ADMIN'] };
  if (status === 'active') where.isActive = true;
  if (status === 'inactive') where.isActive = false;
  if (search.trim()) where.OR = [
    { name: { contains: search.trim(), mode: 'insensitive' } },
    { email: { contains: search.trim(), mode: 'insensitive' } },
    { phone: { contains: search.trim() } },
  ];
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, select: accountSelect, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: paging.skip, take: paging.pageSize }),
    prisma.user.count({ where }),
  ]);
  return paginated(items, total, paging.page, paging.pageSize);
};

const recentBookingSelect = {
  id: true, bookingCode: true, bookingStatus: true, paymentStatus: true, totalAmount: true, isOffline: true, bookingType: true, createdAt: true,
  guestName: true,
  turf: { select: { id: true, name: true } },
  court: { select: { name: true } },
  slot: { select: { startTimeUTC: true, endTimeUTC: true } },
  user: { select: { id: true, name: true } },
};

const recentActivity = (targetType, targetId) => prisma.adminAction.findMany({
  where: { targetType, targetId }, orderBy: { createdAt: 'desc' }, take: 10,
  select: { id: true, actorName: true, action: true, summary: true, createdAt: true },
});

/** One person: account, their venues, recent bookings, totals and what admins changed on it. */
export const getAccount = async (id) => {
  const account = await prisma.user.findUnique({
    where: { id },
    select: { ...accountSelect, emailVerifiedAt: true, updatedAt: true, turfs: { select: { id: true, name: true, status: true, location: true } } },
  });
  if (!account) throw httpError(404, 'Account not found.');
  const [bookings, spent, activity] = await Promise.all([
    prisma.booking.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 10, select: recentBookingSelect }),
    prisma.booking.aggregate({ where: { userId: id, bookingStatus: 'CONFIRMED' }, _sum: { totalAmount: true }, _count: true }),
    recentActivity('ACCOUNT', id),
  ]);
  return { ...account, bookings, stats: { confirmedBookings: spent._count, spent: spent._sum.totalAmount || 0 }, activity };
};

export const listTurfs = async ({ search = '', status = '', page = 1, pageSize = 25 }, now = new Date()) => {
  const paging = pageOptions({ page, pageSize });
  const where = status === 'NO_SLOTS' ? noSlotsWhere(now) : {};
  if (['ACTIVE', 'INACTIVE', 'MAINTENANCE'].includes(status)) where.status = status;
  if (search.trim()) where.OR = [
    { name: { contains: search.trim(), mode: 'insensitive' } },
    { location: { contains: search.trim(), mode: 'insensitive' } },
    { address: { contains: search.trim(), mode: 'insensitive' } },
    { owner: { name: { contains: search.trim(), mode: 'insensitive' } } },
    { owner: { email: { contains: search.trim(), mode: 'insensitive' } } },
  ];
  const [items, total] = await Promise.all([
    prisma.turf.findMany({ where, take: paging.pageSize, skip: paging.skip, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true, name: true, location: true, address: true, contactNumber: true, status: true, createdAt: true, images: true, owner: { select: { id: true, name: true, email: true, isActive: true } }, _count: { select: { courts: true, bookings: true } } } }),
    prisma.turf.count({ where }),
  ]);
  return paginated(items, total, paging.page, paging.pageSize);
};

/** One venue: details, owner, courts (with their last slot), 30-day numbers, recent bookings, admin changes. */
export const getTurf = async (id, now = new Date()) => {
  const turf = await prisma.turf.findUnique({
    where: { id },
    select: {
      id: true, name: true, location: true, address: true, contactNumber: true, googleMapsUrl: true, status: true,
      openingTime: true, closingTime: true, facilities: true, images: true, createdAt: true,
      owner: { select: { id: true, name: true, email: true, phone: true, isActive: true } },
      courtSets: { select: { id: true, name: true, type: true } },
      courts: { orderBy: { name: 'asc' }, select: { id: true, name: true, type: true, status: true, pricePerHour: true, weekendPricePerHour: true, courtSetId: true } },
    },
  });
  if (!turf) throw httpError(404, 'Venue not found.');
  const since = new Date(now.getTime() - TREND_DAYS * DAY_MS);
  const courtIds = turf.courts.map((c) => c.id);
  const [lastSlots, upcomingGames, last30, bookings, activity] = await Promise.all([
    courtIds.length ? prisma.slot.groupBy({ by: ['courtId'], where: { courtId: { in: courtIds }, startTimeUTC: { gt: now } }, _max: { startTimeUTC: true } }) : [],
    prisma.booking.count({ where: { turfId: id, bookingStatus: 'CONFIRMED', slot: { startTimeUTC: { gt: now } } } }),
    prisma.booking.aggregate({ where: { turfId: id, bookingStatus: 'CONFIRMED', slot: { startTimeUTC: { gte: since, lte: now } } }, _count: true, _sum: { totalAmount: true } }),
    prisma.booking.findMany({ where: { turfId: id }, orderBy: { createdAt: 'desc' }, take: 10, select: recentBookingSelect }),
    recentActivity('VENUE', id),
  ]);
  const lastSlotByCourt = new Map(lastSlots.map((row) => [row.courtId, row._max.startTimeUTC]));
  return {
    ...turf,
    courts: turf.courts.map((court) => ({ ...court, lastSlotAt: lastSlotByCourt.get(court.id) || null })),
    stats: { upcomingGames, games30Days: last30._count, value30Days: last30._sum.totalAmount || 0 },
    bookings,
    activity,
  };
};

export const listBookings = async ({ search = '', status = '', page = 1, pageSize = 25 }) => {
  const paging = pageOptions({ page, pageSize });
  const where = {};
  if (['PENDING', 'CONFIRMED', 'CANCELLED'].includes(status)) where.bookingStatus = status;
  if (status === 'WALK_IN') where.isOffline = true;
  if (search.trim()) where.OR = [
    { bookingCode: { contains: search.trim(), mode: 'insensitive' } },
    { guestName: { contains: search.trim(), mode: 'insensitive' } },
    { guestPhone: { contains: search.trim() } },
    { user: { name: { contains: search.trim(), mode: 'insensitive' } } },
    { user: { email: { contains: search.trim(), mode: 'insensitive' } } },
    { turf: { name: { contains: search.trim(), mode: 'insensitive' } } },
    { court: { name: { contains: search.trim(), mode: 'insensitive' } } },
  ];
  const [items, total] = await Promise.all([
    prisma.booking.findMany({ where, take: paging.pageSize, skip: paging.skip, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], include: { turf: { select: { id: true, name: true } }, court: { select: { name: true } }, slot: { select: { startTimeUTC: true, endTimeUTC: true } }, user: { select: { id: true, name: true, email: true, phone: true } }, payment: { select: { status: true, amount: true, refund: { select: { status: true, providerRefundId: true } } } }, bookingGroup: { select: { id: true, bookingStatus: true, paymentStatus: true } } } }),
    prisma.booking.count({ where }),
  ]);
  return paginated(items, total, paging.page, paging.pageSize);
};

export const listPayments = async ({ search = '', status = '', page = 1, pageSize = 25 }) => {
  const paging = pageOptions({ page, pageSize });
  const where = {};
  if (['PENDING', 'SUCCESS', 'FAILED'].includes(status)) where.status = status;
  if (status === 'REFUNDS') where.refund = { isNot: null };
  if (status === 'REFUND_ATTENTION') where.refund = { status: { in: REFUND_ATTENTION } };
  if (search.trim()) where.OR = [
    { razorpayOrderId: { contains: search.trim(), mode: 'insensitive' } },
    { razorpayPaymentId: { contains: search.trim(), mode: 'insensitive' } },
    { booking: { bookingCode: { contains: search.trim(), mode: 'insensitive' } } },
    { booking: { user: { email: { contains: search.trim(), mode: 'insensitive' } } } },
    { bookingGroup: { bookings: { some: { bookingCode: { contains: search.trim(), mode: 'insensitive' } } } } },
  ];
  const [items, total] = await Promise.all([
    prisma.payment.findMany({ where, take: paging.pageSize, skip: paging.skip, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true, amount: true, currency: true, platformFee: true, ownerShare: true, status: true, provider: true, failureReason: true, createdAt: true, updatedAt: true, razorpayOrderId: true, razorpayPaymentId: true, booking: { select: { id: true, bookingCode: true, bookingStatus: true, turf: { select: { name: true } }, user: { select: { name: true, email: true } } } }, bookingGroup: { select: { id: true, bookingStatus: true, user: { select: { name: true, email: true } }, turf: { select: { name: true } }, bookings: { take: 5, select: { bookingCode: true } } } }, refund: { select: { id: true, status: true, amountPaise: true, providerRefundId: true, failureReason: true, processedAt: true, attemptCount: true, updatedAt: true } } } }),
    prisma.payment.count({ where }),
  ]);
  return paginated(items, total, paging.page, paging.pageSize);
};

export const listActivity = async ({ search = '', status = '', page = 1, pageSize = 25 }) => {
  const paging = pageOptions({ page, pageSize });
  const where = {};
  if (['VENUE', 'COURT', 'ACCOUNT', 'BOOKING', 'REFUND', 'OWNER_REQUEST', 'SETTINGS'].includes(status)) where.targetType = status;
  if (search.trim()) where.OR = [
    { summary: { contains: search.trim(), mode: 'insensitive' } },
    { actorName: { contains: search.trim(), mode: 'insensitive' } },
  ];
  const [items, total] = await Promise.all([
    prisma.adminAction.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: paging.skip, take: paging.pageSize }),
    prisma.adminAction.count({ where }),
  ]);
  return paginated(items, total, paging.page, paging.pageSize);
};

export const getSettings = () => describePlatformSettings();

// ---------------------------------------------------------------------------------------------
// Changes (each one is written to the activity log)
// ---------------------------------------------------------------------------------------------

const TURF_STATUS_WORDS = { ACTIVE: 'reopened', INACTIVE: 'hidden from players', MAINTENANCE: 'put under maintenance' };

/** Hide a venue, put it under maintenance or reopen it. Uses the owner's own update path (same locks). */
export const setTurfStatus = async (actorId, turfId, status) => {
  if (!TURF_STATUS_WORDS[status]) throw httpError(400, 'Status must be ACTIVE, INACTIVE or MAINTENANCE.');
  const turf = await prisma.turf.findUnique({ where: { id: turfId }, select: { ownerId: true, name: true, status: true } });
  if (!turf) throw httpError(404, 'Venue not found.');
  if (turf.status === status) return turf;
  return withAdminLog(actorId, {
    action: 'VENUE_STATUS', targetType: 'VENUE', targetId: turfId,
    summary: `${turf.name} ${TURF_STATUS_WORDS[status]}`, details: { from: turf.status, to: status },
  }, () => turfService.updateOwnedTurf(turfId, turf.ownerId, { status }));
};

/** Pause or reopen one court (linked courts follow, exactly as when the owner does it). */
export const setCourtStatus = async (actorId, courtId, status) => {
  if (!['ACTIVE', 'INACTIVE'].includes(status)) throw httpError(400, 'Status must be ACTIVE or INACTIVE.');
  const court = await prisma.court.findUnique({ where: { id: courtId }, select: { name: true, status: true, turf: { select: { id: true, name: true, ownerId: true } } } });
  if (!court) throw httpError(404, 'Court not found.');
  if (court.status === status) return court;
  return withAdminLog(actorId, {
    action: 'COURT_STATUS', targetType: 'VENUE', targetId: court.turf.id,
    summary: `${court.name} at ${court.turf.name} ${status === 'ACTIVE' ? 'reopened' : 'paused'}`, details: { courtId, from: court.status, to: status },
  }, () => turfService.updateCourt(courtId, { status }, court.turf.ownerId));
};

/** The target of an account change, refusing the actor's own account and super admins. */
const manageableAccount = async (actorId, targetId, verb) => {
  if (actorId === targetId) throw httpError(400, `You cannot ${verb} your own account.`);
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { id: true, name: true, email: true, role: true, isActive: true, deletedAt: true, _count: { select: { turfs: true } } } });
  if (!target) throw httpError(404, 'Account not found.');
  if (target.deletedAt) throw httpError(409, 'This account has been deleted.');
  if (target.role === 'SUPER_ADMIN') throw httpError(403, 'Super admin accounts cannot be changed here.');
  return target;
};

/** Suspend or reactivate any player, owner or staff admin. A suspended account is signed out on its next request. */
export const setAccountStatus = async (actorId, targetId, isActive) => {
  const target = await manageableAccount(actorId, targetId, isActive ? 'reactivate' : 'suspend');
  if (target.isActive === isActive) return prisma.user.findUnique({ where: { id: targetId }, select: accountSelect });
  return withAdminLog(actorId, {
    action: isActive ? 'ACCOUNT_REACTIVATED' : 'ACCOUNT_SUSPENDED', targetType: 'ACCOUNT', targetId,
    summary: `${target.name} (${target.email}) ${isActive ? 'reactivated' : 'suspended'}`,
  }, () => prisma.user.update({ where: { id: targetId }, data: { isActive }, select: accountSelect }));
};

const ROLE_WORDS = { USER: 'player', OWNER: 'owner', ADMIN: 'staff admin' };

/** Make a player an owner or staff admin, or back. Owners keep their role while they still have venues. */
export const changeRole = async (actorId, targetId, role) => {
  if (!ROLE_WORDS[role]) throw httpError(400, 'Role must be USER, OWNER or ADMIN.');
  const target = await manageableAccount(actorId, targetId, 'change the role of');
  if (target.role === role) return prisma.user.findUnique({ where: { id: targetId }, select: accountSelect });
  if (target.role === 'OWNER' && target._count.turfs > 0) {
    throw httpError(409, `${target.name} still owns ${target._count.turfs === 1 ? 'a venue' : `${target._count.turfs} venues`}. Delete or move them first.`);
  }
  return withAdminLog(actorId, {
    action: 'ACCOUNT_ROLE', targetType: 'ACCOUNT', targetId,
    summary: `${target.name} changed from ${ROLE_WORDS[target.role]} to ${ROLE_WORDS[role]}`, details: { from: target.role, to: role },
  }, () => prisma.user.update({ where: { id: targetId }, data: { role }, select: accountSelect }));
};

/** 12 characters without look-alikes (0/O, 1/l/I), easy to read out over the phone. */
const temporaryPassword = () => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(12), (byte) => alphabet[byte % alphabet.length]).join('');
};

/**
 * Give an account a new temporary password and return it once, for the admin to pass on.
 * Signs them out everywhere. The password itself is never stored in the log.
 */
export const resetPassword = async (actorId, targetId) => {
  const target = await manageableAccount(actorId, targetId, 'reset the password of');
  const password = temporaryPassword();
  const passwordHash = await bcrypt.hash(password, 12);
  await withAdminLog(actorId, {
    action: 'PASSWORD_RESET', targetType: 'ACCOUNT', targetId,
    summary: `Temporary password set for ${target.name} (${target.email})`,
  }, () => prisma.user.update({ where: { id: targetId }, data: { passwordHash, sessionVersion: { increment: 1 }, sessionEndReason: 'PASSWORD_RESET_BY_ADMIN', sessionEndedAt: new Date() } }));
  return { email: target.email, temporaryPassword: password };
};

/** Email a "forgot password" code to someone who is locked out, so nobody but them sees the new password. */
export const sendResetCode = async (actorId, targetId) => {
  const target = await manageableAccount(actorId, targetId, 'send a reset code to');
  await withAdminLog(actorId, {
    action: 'RESET_CODE_SENT', targetType: 'ACCOUNT', targetId,
    summary: `Password reset code emailed to ${target.name} (${target.email})`,
  }, () => sendResetCodeFor(targetId));
  return { email: target.email };
};

/** End every session of an account (lost phone, shared login). They can log straight back in with their password. */
export const signOutEverywhere = async (actorId, targetId) => {
  const target = await manageableAccount(actorId, targetId, 'sign out');
  await withAdminLog(actorId, {
    action: 'SIGNED_OUT_EVERYWHERE', targetType: 'ACCOUNT', targetId,
    summary: `${target.name} (${target.email}) signed out on every device`,
  }, () => prisma.user.update({ where: { id: targetId }, data: { sessionVersion: { increment: 1 }, sessionEndReason: 'SIGNED_OUT_BY_ADMIN', sessionEndedAt: new Date() } }));
  return { email: target.email };
};

export const deleteAccount = async (actorId, targetId) => {
  if (actorId === targetId) throw httpError(400, 'You cannot delete your own account.');
  const target = await prisma.user.findUnique({ where: { id: targetId }, select: { name: true, email: true, role: true } });
  if (!target) throw httpError(404, 'Account not found.');
  return withAdminLog(actorId, (result) => ({
    action: 'ACCOUNT_DELETED', targetType: 'ACCOUNT', targetId,
    summary: `${target.name} (${target.email}) deleted${result?.deactivatedTurfs ? `; ${result.deactivatedTurfs} venue(s) hidden` : ''}`,
  }), () => eraseAccount(targetId, { roles: ['USER', 'OWNER'], select: accountSelect }));
};

const createStaffAccount = (role) => async (actorId, { name, email, password, phone }) => {
  const passwordHash = await bcrypt.hash(password, 12);
  return withAdminLog(actorId, (user) => ({
    action: role === 'ADMIN' ? 'ADMIN_CREATED' : 'OWNER_CREATED', targetType: 'ACCOUNT', targetId: user.id,
    summary: `${ROLE_WORDS[role][0].toUpperCase()}${ROLE_WORDS[role].slice(1)} account created for ${name} (${email})`,
  }), async () => {
    try {
      return await prisma.user.create({
        data: { name, email, passwordHash, phone, role, emailVerifiedAt: new Date() },
        select: { id: true, name: true, email: true, phone: true, role: true, isActive: true, createdAt: true },
      });
    } catch (error) {
      if (error?.code === 'P2002') throw httpError(409, 'An account with this email already exists.');
      throw error;
    }
  });
};

export const createAdmin = createStaffAccount('ADMIN');
export const createOwner = createStaffAccount('OWNER');

/** Cancel any booking (the whole multi-slot booking); a paid online booking is refunded automatically. */
export const cancelBooking = async (actorId, bookingId) => {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, select: { bookingCode: true, turf: { select: { name: true } } } });
  if (!booking) throw httpError(404, 'Booking not found.');
  return withAdminLog(actorId, {
    action: 'BOOKING_CANCELLED', targetType: 'BOOKING', targetId: bookingId,
    summary: `Booking ${booking.bookingCode || bookingId} at ${booking.turf.name} cancelled`,
  }, () => bookingService.updateStatus(bookingId, 'CANCELLED'));
};

const refundFor = async (refundId) => {
  const refund = await prisma.refund.findUnique({ where: { id: refundId }, select: { id: true, status: true, amountPaise: true, payment: { select: { razorpayPaymentId: true } } } });
  if (!refund) throw httpError(404, 'Refund not found.');
  if (refund.status === 'PROCESSED') throw httpError(409, 'This refund is already complete.');
  if (refund.status === 'PROCESSING') throw httpError(409, 'This refund is being processed right now. Try again in a minute.');
  return refund;
};

/**
 * Ask Razorpay about a refund again, now. One that ran out of automatic attempts gets a fresh set:
 * each attempt first looks for an existing Razorpay refund for it, so the player is never paid twice.
 */
export const recheckRefund = async (actorId, refundId) => {
  const refund = await refundFor(refundId);
  return withAdminLog(actorId, {
    action: 'REFUND_RECHECK', targetType: 'REFUND', targetId: refundId,
    summary: `Refund of Rs ${refund.amountPaise / 100} sent back to Razorpay (${refund.payment.razorpayPaymentId || 'no payment id'})`,
  }, () => prisma.refund.update({
    where: { id: refundId },
    data: { nextAttemptAt: new Date(), ...(refund.status === 'RECONCILIATION_REQUIRED' ? { status: 'PENDING', attemptCount: 0 } : {}) },
    select: { id: true, status: true, nextAttemptAt: true },
  }));
};

/** Mark a refund as paid by hand (for example by UPI) when Razorpay could not do it. The player is emailed. */
export const settleRefund = async (actorId, refundId, note) => {
  const refund = await refundFor(refundId);
  if (!REFUND_ATTENTION.includes(refund.status)) throw httpError(409, 'Only failed refunds can be marked as paid by hand.');
  const cleanNote = String(note || '').trim().slice(0, 500);
  if (cleanNote.length < 3) throw httpError(400, 'Say how the refund was paid (for example "UPI to 98xxxx, ref 1234").');
  return withAdminLog(actorId, {
    action: 'REFUND_SETTLED', targetType: 'REFUND', targetId: refundId,
    summary: `Refund of Rs ${refund.amountPaise / 100} marked as paid by hand`, details: { note: cleanNote },
  }, () => refundRepo.updateRefundJob(refundId, { status: 'PROCESSED', processedAt: new Date(), failureReason: null }));
};

/** Change platform rules. All values are checked first; nothing is saved unless all are valid. */
export const updateSettings = async (actorId, values) => {
  const entries = Object.entries(values || {});
  if (!entries.length) throw httpError(400, 'Nothing to change.');
  for (const [key, value] of entries) {
    const problem = value === null ? (PLATFORM_SETTINGS[key] ? null : `Unknown setting: ${key}`) : settingProblem(key, value);
    if (problem) throw httpError(400, problem);
  }
  const before = Object.fromEntries(describePlatformSettings().map((s) => [s.key, s.value]));
  const actor = await actorFor(actorId);
  await prisma.$transaction(async (tx) => {
    for (const [key, value] of entries) {
      if (value === null) await tx.platformSetting.deleteMany({ where: { key } });
      else await tx.platformSetting.upsert({ where: { key }, create: { key, value, updatedById: actorId }, update: { value, updatedById: actorId } });
    }
    const words = entries.map(([key, value]) => {
      const d = PLATFORM_SETTINGS[key];
      if (d.toggle || d.choices || d.version) {
        const after = value === null ? `${settingValueText(key, d.defaultValue())} (default)` : settingValueText(key, value);
        return `${d.label}: ${settingValueText(key, before[key])} → ${after}`;
      }
      const shown = value === null ? `${d.defaultValue()} (default)` : value;
      return `${d.label}: ${before[key]} → ${shown} ${d.unit}`;
    });
    await recordAdminAction(tx, actor, {
      action: 'SETTINGS_CHANGED', targetType: 'SETTINGS', summary: words.join('; '),
      details: Object.fromEntries(entries.map(([key, value]) => [key, { from: before[key], to: value }])),
    });
  });
  applyPlatformSettings(Object.fromEntries(entries));
  return describePlatformSettings();
};
