import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import prisma from '../../core/config/db.js';
import { sendEmailVerificationCode } from '../../core/services/email.service.js';
import { logger } from '../../core/config/logger.js';

const OTP_TTL_MS = 10 * 60_000;
const OTP_RESEND_COOLDOWN_MS = 60_000;
const MAX_OTP_ATTEMPTS = 5;

const hashCode = (email, code) => {
  const secret = process.env.EMAIL_OTP_SECRET || (process.env.NODE_ENV !== 'production' ? process.env.JWT_SECRET : '');
  if (!secret) throw new Error('EMAIL_OTP_SECRET is not configured.');
  return createHmac('sha256', secret).update(`${email}:${code}`).digest('hex');
};

const issueCode = async (userId, { enforceCooldown = true } = {}) => {
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);
  const user = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    if (!rows.length) return null;
    const current = await tx.user.findUnique({ where: { id: userId } });
    if (!current || current.emailVerifiedAt || !current.isActive) return null;
    if (enforceCooldown && current.emailOtpLastSentAt
      && now.getTime() - current.emailOtpLastSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      const error = new Error('Wait one minute before requesting another verification code.');
      error.status = 429;
      throw error;
    }
    await tx.user.update({
      where: { id: userId },
      data: {
        emailOtpHash: hashCode(current.email, code),
        emailOtpExpiresAt: expiresAt,
        emailOtpAttempts: 0,
        emailOtpLastSentAt: now
      }
    });
    return { email: current.email, name: current.name };
  });
  if (user) {
    try {
      await sendEmailVerificationCode({ to: user.email, name: user.name, code });
    } catch (error) {
      await prisma.user.updateMany({
        where: { id: userId, emailOtpHash: hashCode(user.email, code) },
        data: { emailOtpLastSentAt: null }
      });
      throw error;
    }
  }
  return Boolean(user);
};

export const sendSignupVerificationCode = async (userId) => {
  await issueCode(userId, { enforceCooldown: false });
};

export const resendSignupVerificationCode = async (email) => {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, emailVerifiedAt: true, isActive: true }
  });
  if (!user || user.emailVerifiedAt || !user.isActive) return;
  try {
    await issueCode(user.id);
  } catch (error) {
    if (error.status !== 429) logger.error('Email verification code could not be sent', error);
  }
};

export const verifySignupCode = async (emailInput, code) => {
  const email = emailInput.trim().toLowerCase();
  return await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw`SELECT id FROM "User" WHERE email = ${email} FOR UPDATE`;
    if (!rows.length) return null;
    const user = await tx.user.findUnique({ where: { email } });
    if (!user || !user.isActive || user.emailVerifiedAt || !user.emailOtpHash
      || !user.emailOtpExpiresAt || user.emailOtpExpiresAt <= new Date()
      || user.emailOtpAttempts >= MAX_OTP_ATTEMPTS) return null;

    const expected = Buffer.from(user.emailOtpHash, 'hex');
    const supplied = Buffer.from(hashCode(email, code), 'hex');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      const attempts = user.emailOtpAttempts + 1;
      await tx.user.update({
        where: { id: user.id },
        data: {
          emailOtpAttempts: attempts,
          ...(attempts >= MAX_OTP_ATTEMPTS ? { emailOtpHash: null, emailOtpExpiresAt: null } : {})
        }
      });
      return null;
    }

    return await tx.user.update({
      where: { id: user.id },
      data: {
        emailVerifiedAt: new Date(),
        emailOtpHash: null,
        emailOtpExpiresAt: null,
        emailOtpAttempts: 0,
        emailOtpLastSentAt: null
      },
      select: { id: true, name: true, email: true, role: true, sessionVersion: true }
    });
  });
};
