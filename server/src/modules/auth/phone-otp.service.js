import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../../core/config/db.js';
import { normalizePhone } from '../../core/utils/phone.js';
import { logger } from '../../core/config/logger.js';

// Phone sign-in for players: a 6-digit code by SMS, then either the player's account or,
// for a new number, name and email to create one.
//
// DEVELOPMENT ONLY: no SMS provider is connected yet, so in development the code is printed
// in the server console. Elsewhere, requesting a code fails clearly until one is added in
// `deliverCode` (players keep signing in with email).
// TODO: connect an SMS provider (e.g. MSG91 or Twilio) in deliverCode.

const CODE_TTL_MS = 10 * 60_000;
const RESEND_COOLDOWN_MS = 60_000;
const MAX_ATTEMPTS = 5;
const SIGNUP_PROOF_TTL = '15m';
const PROOF_PURPOSE = 'phone-signup';

const smsAvailable = () => process.env.NODE_ENV === 'development';

const httpError = (status, message, publicCode) => Object.assign(new Error(message), { status, ...(publicCode ? { publicCode } : {}) });

const otpSecret = () => {
  const secret = process.env.PHONE_OTP_SECRET || process.env.EMAIL_OTP_SECRET || (process.env.NODE_ENV !== 'production' ? process.env.JWT_SECRET : '');
  if (!secret) throw new Error('PHONE_OTP_SECRET is not configured.');
  return secret;
};
const hashCode = (phone, code) => createHmac('sha256', otpSecret()).update(`phone:${phone}:${code}`).digest('hex');

const deliverCode = async (phone, code) => {
  logger.warn(`[dev] Sign-in code for ******${phone.slice(-4)}: ${code}`);
};

/** Sends a sign-in code to a 10-digit phone number. */
export const requestCode = async (phoneInput) => {
  const phone = normalizePhone(phoneInput);
  if (!smsAvailable()) {
    throw httpError(503, 'Phone sign-in is not available yet. Log in with your email instead.', 'PHONE_SIGNIN_UNAVAILABLE');
  }
  const now = new Date();
  const existing = await prisma.phoneOtp.findUnique({ where: { phone } });
  if (existing && now.getTime() - existing.lastSentAt.getTime() < RESEND_COOLDOWN_MS) {
    throw httpError(429, 'Wait a minute before asking for another code.');
  }
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const data = { codeHash: hashCode(phone, code), expiresAt: new Date(now.getTime() + CODE_TTL_MS), attempts: 0, lastSentAt: now };
  await prisma.phoneOtp.upsert({ where: { phone }, create: { phone, ...data }, update: data });
  await deliverCode(phone, code);
  return { sent: true, resendInSeconds: RESEND_COOLDOWN_MS / 1000 };
};

/** Checks a code and uses it up. True when it matches; wrong codes count towards the limit. */
const consumeCode = async (phone, code) => prisma.$transaction(async (tx) => {
  const rows = await tx.$queryRaw`SELECT phone FROM "PhoneOtp" WHERE phone = ${phone} FOR UPDATE`;
  if (!rows.length) return false;
  const otp = await tx.phoneOtp.findUnique({ where: { phone } });
  if (!otp || otp.expiresAt <= new Date() || otp.attempts >= MAX_ATTEMPTS) return false;
  const expected = Buffer.from(otp.codeHash, 'hex');
  const supplied = Buffer.from(hashCode(phone, code), 'hex');
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    const attempts = otp.attempts + 1;
    if (attempts >= MAX_ATTEMPTS) await tx.phoneOtp.delete({ where: { phone } });
    else await tx.phoneOtp.update({ where: { phone }, data: { attempts } });
    return false;
  }
  await tx.phoneOtp.delete({ where: { phone } });
  return true;
});

const playersWithPhone = (phone) => prisma.user.findMany({
  where: { phone, deletedAt: null },
  select: { id: true, name: true, email: true, role: true, isActive: true, sessionVersion: true },
});

/**
 * Verifies the code. A player account with this number is signed in (`session`); a new
 * number gets a short-lived `signupProof` to finish with name and email. Owner and admin
 * accounts keep signing in with email and password.
 */
export const verifyCode = async (phoneInput, code, toSession) => {
  const phone = normalizePhone(phoneInput);
  if (!(await consumeCode(phone, code))) {
    throw httpError(400, 'That code is wrong or has expired. Ask for a new one.');
  }
  const accounts = await playersWithPhone(phone);
  if (accounts.some((a) => a.role !== 'USER')) {
    throw httpError(403, 'This number belongs to an owner or admin account. Log in with your email and password.', 'USE_EMAIL_LOGIN');
  }
  if (accounts.length > 1) {
    throw httpError(409, 'More than one account uses this number. Log in with your email instead.', 'USE_EMAIL_LOGIN');
  }
  if (accounts.length === 1) {
    if (!accounts[0].isActive) throw httpError(403, 'This account has been deactivated. Contact support.');
    return { session: toSession(accounts[0]) };
  }
  return { signupProof: jwt.sign({ phone, purpose: PROOF_PURPOSE }, process.env.JWT_SECRET, { expiresIn: SIGNUP_PROOF_TTL }) };
};

/** Creates a player account for a verified new number, then signs it in. */
export const completeSignup = async ({ signupProof, name, email: emailInput }, { toSession, emailVerified }) => {
  let phone;
  try {
    const proof = jwt.verify(signupProof, process.env.JWT_SECRET);
    if (proof?.purpose !== PROOF_PURPOSE || typeof proof.phone !== 'string') throw new Error('bad proof');
    phone = proof.phone;
  } catch {
    throw httpError(400, 'Your phone check has expired. Start again.');
  }
  const email = emailInput.trim().toLowerCase();
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) {
    throw httpError(409, 'An account with this email already exists. Log in with your email instead.', 'USE_EMAIL_LOGIN');
  }
  // The same number may have been registered meanwhile (another device).
  if ((await playersWithPhone(phone)).length) {
    throw httpError(409, 'This number already has an account. Ask for a new code to sign in.');
  }
  // No password: the player signs in with their phone (or resets one later).
  const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
  try {
    const user = await prisma.user.create({
      data: { name: name.trim(), email, phone, passwordHash, role: 'USER', emailVerifiedAt: emailVerified ? new Date() : null },
    });
    return toSession(user);
  } catch (error) {
    // The same email signed up a moment ago (another request).
    if (error?.code === 'P2002') throw httpError(409, 'An account with this email already exists. Log in with your email instead.', 'USE_EMAIL_LOGIN');
    throw error;
  }
};
