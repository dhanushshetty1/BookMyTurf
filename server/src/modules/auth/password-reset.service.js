import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import prisma from '../../core/config/db.js';
import { sendPasswordResetCode } from '../../core/services/email.service.js';
import { logger } from '../../core/config/logger.js';

// "Forgot password": a 6-digit code by email, then a new password. Setting it bumps the
// account's session version, so every other signed-in device is logged out.
//
// DEVELOPMENT ONLY: the code is also printed in the server console, because local email
// delivery may not be set up (and test accounts often use made-up addresses).

const CODE_TTL_MS = 15 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const MAX_ATTEMPTS = 5;

const isDevelopment = () => process.env.NODE_ENV === 'development';
const httpError = (status, message) => Object.assign(new Error(message), { status });

const hashCode = (userId, code) => {
  const secret = process.env.EMAIL_OTP_SECRET || (process.env.NODE_ENV !== 'production' ? process.env.JWT_SECRET : '');
  if (!secret) throw new Error('EMAIL_OTP_SECRET is not configured.');
  return createHmac('sha256', secret).update(`password-reset:${userId}:${code}`).digest('hex');
};

const maskEmail = (email) => email.replace(/^(.).*(@.*)$/, '$1***$2');

const resettableAccount = (where) => prisma.user.findFirst({
  where: { ...where, isActive: true, deletedAt: null },
  select: { id: true, name: true, email: true },
});

/**
 * Stores a fresh code and emails it. Returns false (sends nothing) while the last code is
 * under a minute old. Email failures throw, except in development where the console copy is enough.
 */
const issueCode = async (user, { byAdmin = false } = {}) => {
  const now = new Date();
  const existing = await prisma.passwordResetCode.findUnique({ where: { userId: user.id }, select: { lastSentAt: true } });
  if (existing && now.getTime() - existing.lastSentAt.getTime() < RESEND_COOLDOWN_MS) return false;

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const data = { codeHash: hashCode(user.id, code), expiresAt: new Date(now.getTime() + CODE_TTL_MS), attempts: 0, lastSentAt: now };
  await prisma.passwordResetCode.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });

  if (isDevelopment()) logger.warn(`[dev] Password reset code for ${maskEmail(user.email)}: ${code}`);
  try {
    await sendPasswordResetCode({ to: user.email, name: user.name, code, minutes: CODE_TTL_MS / 60_000, byAdmin });
  } catch (error) {
    if (isDevelopment()) return true;
    // Let them ask again straight away instead of waiting out the cooldown for an email that never left.
    await prisma.passwordResetCode.deleteMany({ where: { userId: user.id, codeHash: data.codeHash } });
    throw error;
  }
  return true;
};

/** Player or owner asks for a code. Always the same answer, so nobody can probe which emails have accounts. */
export const requestPasswordReset = async (emailInput) => {
  const user = await resettableAccount({ email: emailInput.trim().toLowerCase() });
  if (user) {
    try {
      await issueCode(user);
    } catch (error) {
      logger.error('A password reset code could not be sent', error);
    }
  }
  return { message: 'If an account uses this email, we have sent it a code.', resendInSeconds: RESEND_COOLDOWN_MS / 1000 };
};

/**
 * Checks the code and sets the new password. Signs the account out everywhere else and
 * returns a fresh session for this device. A correct code also proves the email address.
 */
export const resetPasswordWithCode = async ({ email: emailInput, code, newPassword }, { toSession }) => {
  const email = emailInput.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(newPassword, 10);
  const user = await prisma.$transaction(async (tx) => {
    const account = await tx.user.findFirst({ where: { email, isActive: true, deletedAt: null }, select: { id: true, emailVerifiedAt: true } });
    if (!account) return null;
    const rows = await tx.$queryRaw`SELECT "userId" FROM "PasswordResetCode" WHERE "userId" = ${account.id} FOR UPDATE`;
    if (!rows.length) return null;
    const reset = await tx.passwordResetCode.findUnique({ where: { userId: account.id } });
    if (!reset || reset.expiresAt <= new Date() || reset.attempts >= MAX_ATTEMPTS) return null;

    const expected = Buffer.from(reset.codeHash, 'hex');
    const supplied = Buffer.from(hashCode(account.id, code), 'hex');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      const attempts = reset.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) await tx.passwordResetCode.delete({ where: { userId: account.id } });
      else await tx.passwordResetCode.update({ where: { userId: account.id }, data: { attempts } });
      return null;
    }

    await tx.passwordResetCode.delete({ where: { userId: account.id } });
    return tx.user.update({
      where: { id: account.id },
      data: { passwordHash, sessionVersion: { increment: 1 }, sessionEndReason: 'PASSWORD_CHANGED', sessionEndedAt: new Date(), emailVerifiedAt: account.emailVerifiedAt || new Date() },
    });
  });
  if (!user) throw httpError(400, 'That code is wrong or has expired. Ask for a new one.');
  return toSession(user);
};

/** An admin emails a code to someone who is locked out. Unlike the public request, failures are reported. */
export const sendResetCodeFor = async (userId) => {
  const user = await resettableAccount({ id: userId });
  if (!user) throw httpError(409, 'Only active accounts can be sent a reset code.');
  let sent;
  try {
    sent = await issueCode(user, { byAdmin: true });
  } catch {
    throw httpError(502, 'The email could not be sent. Check the email settings, or give them a temporary password instead.');
  }
  if (!sent) throw httpError(429, 'A code was sent less than a minute ago. Wait a moment before sending another.');
  return user;
};
