import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import prisma from '../../core/config/db.js';
import { sendOwnerInvitation } from '../../core/services/email.service.js';
import { generateToken } from '../auth/auth.service.js';
import { logger } from '../../core/config/logger.js';

const pageOptions = ({ page = 1, pageSize = 25 }) => {
  const safePage = Math.min(1_000_000, Math.max(1, Math.floor(Number(page) || 1)));
  const safePageSize = Math.min(100, Math.max(1, Math.floor(Number(pageSize) || 25)));
  return { page: safePage, pageSize: safePageSize, skip: (safePage - 1) * safePageSize };
};

const toTokenHash = (token) => createHash('sha256').update(token).digest('hex');
const applicationConflict = (message, status = 409) => Object.assign(new Error(message), { status });

export const submitOwnerApplication = async (data) => {
  const email = data.email.trim().toLowerCase();
  const existingUser = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true, isActive: true } });
  if (existingUser && (existingUser.role !== 'USER' || !existingUser.isActive)) {
    throw applicationConflict('This email is already connected to an account that cannot be converted to an owner. Contact platform support.');
  }

  const current = await prisma.ownerApplication.findUnique({ where: { email } });
  if (current && current.status !== 'REJECTED') {
    throw applicationConflict('An owner application already exists for this email.');
  }
  const applicationData = {
    name: data.name.trim(), email, phone: data.phone.trim(), turfName: data.turfName.trim(),
    turfLocation: data.turfLocation.trim(), message: data.message?.trim() || null,
    status: 'PENDING', reviewNote: null, inviteTokenHash: null, inviteExpiresAt: null,
    invitedAt: null, completedAt: null,
  };
  if (current) return prisma.ownerApplication.update({ where: { id: current.id }, data: applicationData, select: { id: true, status: true, createdAt: true } });
  try {
    return await prisma.ownerApplication.create({ data: applicationData, select: { id: true, status: true, createdAt: true } });
  } catch (error) {
    if (error.code === 'P2002') throw applicationConflict('An owner application already exists for this email.');
    throw error;
  }
};

export const listOwnerApplications = async ({ search = '', status = '', page = 1, pageSize = 25 }) => {
  const paging = pageOptions({ page, pageSize });
  const where = {};
  if (['PENDING', 'INVITING', 'INVITED', 'REJECTED', 'COMPLETED'].includes(status)) where.status = status;
  if (search.trim()) where.OR = [
    { name: { contains: search.trim(), mode: 'insensitive' } },
    { email: { contains: search.trim(), mode: 'insensitive' } },
    { phone: { contains: search.trim() } },
    { turfName: { contains: search.trim(), mode: 'insensitive' } },
    { turfLocation: { contains: search.trim(), mode: 'insensitive' } },
  ];
  const [items, total] = await Promise.all([
    prisma.ownerApplication.findMany({ where, skip: paging.skip, take: paging.pageSize, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], select: { id: true, name: true, email: true, phone: true, turfName: true, turfLocation: true, message: true, status: true, reviewNote: true, inviteExpiresAt: true, invitedAt: true, completedAt: true, createdAt: true } }),
    prisma.ownerApplication.count({ where }),
  ]);
  return { items, page: paging.page, pageSize: paging.pageSize, total, totalPages: Math.max(1, Math.ceil(total / paging.pageSize)) };
};

/**
 * DEVELOPMENT ONLY. Approving an application activates the owner account straight
 * away instead of emailing a one-time registration link (email delivery is not set
 * up for local development yet). New accounts get DEV_OWNER_PASSWORD (default
 * "Vvce@123"); an existing active player account is upgraded and keeps its password.
 * TODO: remove once owner invitation emails are configured for every environment.
 */
const activateOwnerApplicationDirectly = async (applicationId) => {
  const password = process.env.DEV_OWNER_PASSWORD || 'Vvce@123';
  const passwordHash = await bcrypt.hash(password, 12);
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw`SELECT id FROM "OwnerApplication" WHERE id = ${applicationId} FOR UPDATE`;
    if (!locked.length) throw applicationConflict('Owner application not found.', 404);
    const application = await tx.ownerApplication.findUnique({ where: { id: applicationId } });
    if (application.status === 'COMPLETED' || application.status === 'REJECTED') throw applicationConflict('This application cannot be activated.');

    const existing = await tx.user.findUnique({ where: { email: application.email } });
    let user;
    let createdWithPassword = false;
    if (!existing) {
      user = await tx.user.create({ data: { name: application.name, email: application.email, phone: application.phone, passwordHash, role: 'OWNER', emailVerifiedAt: new Date() } });
      createdWithPassword = true;
    } else if (existing.role === 'USER' && existing.isActive && !existing.deletedAt) {
      user = await tx.user.update({ where: { id: existing.id }, data: { name: application.name, phone: application.phone, role: 'OWNER', emailVerifiedAt: existing.emailVerifiedAt || new Date() } });
    } else {
      throw applicationConflict('This email is already connected to an account that cannot be converted to an owner.');
    }
    await tx.ownerApplication.update({ where: { id: application.id }, data: { status: 'COMPLETED', inviteTokenHash: null, inviteExpiresAt: null, invitedAt: new Date(), completedAt: new Date() } });
    logger.warn(`[dev] Owner application for ${user.email} activated directly (no email sent).`);
    return {
      status: 'COMPLETED',
      activatedDirectly: true,
      email: user.email,
      // Only returned for accounts this call created; upgraded players keep their own password.
      password: createdWithPassword ? password : null,
    };
  });
};

export const issueOwnerInvitation = async (applicationId) => {
  if (process.env.NODE_ENV === 'development') return activateOwnerApplicationDirectly(applicationId);

  const token = randomBytes(32).toString('base64url');
  const tokenHash = toTokenHash(token);
  const now = new Date();
  const sendDeadline = new Date(now.getTime() + 5 * 60_000);
  const finalExpiry = new Date(now.getTime() + 48 * 60 * 60_000);

  const application = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw`SELECT id FROM "OwnerApplication" WHERE id = ${applicationId} FOR UPDATE`;
    if (!locked.length) throw applicationConflict('Owner application not found.', 404);
    const current = await tx.ownerApplication.findUnique({ where: { id: applicationId } });
    if (current.status === 'COMPLETED' || current.status === 'REJECTED') throw applicationConflict('This application cannot receive an invitation.');
    if (current.status === 'INVITING' && current.inviteExpiresAt > now) throw applicationConflict('An invitation is already being sent. Try again shortly.');
    await tx.ownerApplication.update({ where: { id: applicationId }, data: { status: 'INVITING', inviteTokenHash: tokenHash, inviteExpiresAt: sendDeadline } });
    return current;
  });

  try {
    await sendOwnerInvitation({ to: application.email, name: application.name, turfName: application.turfName, token, expiresAt: finalExpiry });
  } catch (error) {
    logger.error('Owner invitation email failed', {
      statusCode: error.statusCode || null,
      message: error.message || 'Unknown email provider error',
    });
    await prisma.ownerApplication.updateMany({ where: { id: applicationId, status: 'INVITING', inviteTokenHash: tokenHash }, data: { status: 'PENDING', inviteTokenHash: null, inviteExpiresAt: null } });
    const message = process.env.NODE_ENV === 'production'
      ? 'The invitation could not be emailed. Check the email service configuration and try again.'
      : `The invitation could not be emailed: ${error.message || 'Unknown Resend error'}`;
    throw Object.assign(new Error(message), { status: 503, exposeMessage: process.env.NODE_ENV !== 'production' });
  }

  const sent = await prisma.ownerApplication.updateMany({
    where: { id: applicationId, status: 'INVITING', inviteTokenHash: tokenHash },
    data: { status: 'INVITED', inviteExpiresAt: finalExpiry, invitedAt: new Date() },
  });
  if (sent.count !== 1) throw applicationConflict('The application changed while the invitation was being sent. Review it before sending another invite.');
  return { status: 'INVITED', expiresAt: finalExpiry };
};

export const rejectOwnerApplication = async (applicationId, reviewNote = null) => prisma.$transaction(async (tx) => {
  const locked = await tx.$queryRaw`SELECT id FROM "OwnerApplication" WHERE id = ${applicationId} FOR UPDATE`;
  if (!locked.length) throw applicationConflict('Owner application not found.', 404);
  const current = await tx.ownerApplication.findUnique({ where: { id: applicationId } });
  if (current.status === 'COMPLETED') throw applicationConflict('A completed owner account cannot be rejected.');
  if (current.status === 'INVITING' && current.inviteExpiresAt > new Date()) throw applicationConflict('Wait for the invitation send to finish before rejecting this application.');
  return tx.ownerApplication.update({ where: { id: applicationId }, data: { status: 'REJECTED', reviewNote: reviewNote?.trim() || null, inviteTokenHash: null, inviteExpiresAt: null } });
});

/**
 * Where an application stands, for the applicant's phone or browser that sent it (it keeps the
 * application id it got back; ids are random, so only that device can look it up). INVITING
 * reads as PENDING: the email is still being sent.
 */
export const getApplicationStatus = async (applicationId) => {
  const application = await prisma.ownerApplication.findUnique({
    where: { id: applicationId },
    select: { id: true, turfName: true, turfLocation: true, email: true, status: true, reviewNote: true, createdAt: true, updatedAt: true, invitedAt: true, completedAt: true },
  });
  if (!application) throw applicationConflict('We could not find this application.', 404);
  const [user, domain] = application.email.split('@');
  return {
    ...application,
    status: application.status === 'INVITING' ? 'PENDING' : application.status,
    // Enough to recognise the address the link went to, not to read it in full.
    email: `${user.slice(0, 2)}${'•'.repeat(Math.max(1, user.length - 2))}@${domain}`,
  };
};

export const getInvitationDetails = async (token) => {
  const application = await prisma.ownerApplication.findFirst({
    where: { inviteTokenHash: toTokenHash(token), status: 'INVITED', inviteExpiresAt: { gt: new Date() } },
    // id and dates for the "You're in" screen before the password form.
    select: { id: true, name: true, email: true, phone: true, turfName: true, turfLocation: true, createdAt: true, invitedAt: true },
  });
  if (!application) throw applicationConflict('This registration link is invalid, expired, or already used.', 404);
  const existing = await prisma.user.findUnique({ where: { email: application.email }, select: { role: true, isActive: true } });
  return { ...application, requiresPassword: !(existing?.role === 'USER' && existing.isActive) };
};

export const completeOwnerRegistration = async (token, password) => {
  const passwordHash = password ? await bcrypt.hash(password, 12) : null;
  const tokenHash = toTokenHash(token);
  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw`
      SELECT id FROM "OwnerApplication"
      WHERE "inviteTokenHash" = ${tokenHash}
        AND status = 'INVITED'
        AND "inviteExpiresAt" > NOW()
      FOR UPDATE
    `;
    if (!rows.length) throw applicationConflict('This registration link is invalid, expired, or already used.', 404);
    const application = await tx.ownerApplication.findUnique({ where: { id: rows[0].id } });
    const existing = await tx.user.findUnique({ where: { email: application.email } });
    let user;
    if (!existing) {
      if (!passwordHash) throw applicationConflict('Set a password to create your owner account.', 400);
      user = await tx.user.create({ data: { name: application.name, email: application.email, phone: application.phone, passwordHash, role: 'OWNER', emailVerifiedAt: new Date() } });
    } else if (existing.role === 'USER' && existing.isActive) {
      user = await tx.user.update({ where: { id: existing.id }, data: { name: application.name, phone: application.phone, role: 'OWNER', emailVerifiedAt: existing.emailVerifiedAt || new Date() } });
    } else {
      throw applicationConflict('This email is already connected to an account that cannot be converted to an owner. Contact platform support.');
    }
    await tx.ownerApplication.update({ where: { id: application.id }, data: { status: 'COMPLETED', inviteTokenHash: null, inviteExpiresAt: null, completedAt: new Date() } });
    return { id: user.id, name: user.name, email: user.email, role: user.role, token: generateToken(user.id, user.role, user.sessionVersion) };
  });
};
