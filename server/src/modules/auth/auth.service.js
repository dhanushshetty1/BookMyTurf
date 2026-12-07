import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import prisma from '../../core/config/db.js';
import * as userRepo from './user.repo.js';
import { resendSignupVerificationCode, sendSignupVerificationCode, verifySignupCode } from './email-otp.service.js';
import { eraseAccount } from './account-deletion.service.js';
import * as phoneOtp from './phone-otp.service.js';
import * as passwordReset from './password-reset.service.js';
import { logger } from '../../core/config/logger.js';

/** `sv` is the account's session version: changing the password bumps it, ending older sessions. */
export const generateToken = (id, role, sessionVersion = 0) => {
  return jwt.sign({ id, role, sv: sessionVersion }, process.env.JWT_SECRET, { expiresIn: '30d' });
};

// DEVELOPMENT ONLY: email delivery isn't configured locally yet, so sign-up skips the
// emailed verification code: accounts are created verified and logged in at once,
// and older unverified accounts are verified on their next login.
// TODO: remove once verification emails work in every environment.
const skipEmailVerification = () => process.env.NODE_ENV === 'development';

const toSession = (user) => ({
  id: user.id,
  name: user.name,
  email: user.email,
  role: user.role,
  token: generateToken(user.id, user.role, user.sessionVersion),
});

export const register = async (userData) => {
  const email = userData.email.trim().toLowerCase();
  const existingUser = await userRepo.findUserByEmail(email);
  if (existingUser) {
    const error = new Error('User already exists');
    error.status = 400;
    throw error;
  }

  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(userData.password, salt);

  const user = await userRepo.createUser({
    name: userData.name,
    email,
    passwordHash,
    // Public registration always creates player accounts; privileged roles are assigned by admins.
    role: 'USER',
    phone: userData.phone,
    emailVerifiedAt: skipEmailVerification() ? new Date() : null,
  });

  if (skipEmailVerification()) {
    logger.warn(`[dev] Player account ${user.email} created without email verification.`);
    return { verificationRequired: false, ...toSession(user) };
  }

  try {
    await sendSignupVerificationCode(user.id);
    return { verificationRequired: true, email: user.email };
  } catch {
    return { verificationRequired: true, email: user.email, deliveryFailed: true };
  }
};

export const login = async (email, password) => {
  const user = await userRepo.findUserByEmail(email.trim().toLowerCase());
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    const error = new Error('Invalid email or password');
    error.status = 401;
    throw error;
  }

  if (!user.emailVerifiedAt && skipEmailVerification()) {
    await userRepo.updateUser(user.id, { emailVerifiedAt: new Date() });
    user.emailVerifiedAt = new Date();
  }

  if (!user.emailVerifiedAt) {
    const error = new Error('Verify your email before logging in. Request a new verification code from the registration page.');
    error.status = 403;
    error.publicCode = 'EMAIL_NOT_VERIFIED';
    throw error;
  }

  if (!user.isActive) {
    const error = new Error('This account has been deactivated. Contact support.');
    error.status = 403;
    throw error;
  }

  return toSession(user);
};

export const verifyEmail = async (email, code) => {
  const user = await verifySignupCode(email, code);
  if (!user) {
    const error = new Error('The verification code is invalid, expired, or has already been used.');
    error.status = 400;
    throw error;
  }
  return { ...user, token: generateToken(user.id, user.role, user.sessionVersion) };
};

export const resendEmailVerification = async (email) => {
  await resendSignupVerificationCode(email);
  return { message: 'If this email has an unverified account, a verification code will be sent.' };
};

export const getProfile = async (id) => {
  const user = await userRepo.findUserById(id);
  if (!user) {
    const error = new Error('User not found');
    error.status = 404;
    throw error;
  }
  return user;
};

const fail = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

/** Checks a signed-in user's password (for changing it or deleting the account). */
const checkPassword = async (id, password) => {
  const user = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true, passwordHash: true } });
  if (!user) throw fail(404, 'User not found');
  if (!(await bcrypt.compare(password, user.passwordHash))) throw fail(400, 'Your password is not correct.');
  return user;
};

/** The player's own name and phone; returns the updated profile. */
export const updateProfile = async (id, { name, phone }) => {
  await userRepo.updateUser(id, { ...(name !== undefined ? { name } : {}), ...(phone !== undefined ? { phone } : {}) });
  return getProfile(id);
};

export const changePassword = async (id, currentPassword, newPassword) => {
  await checkPassword(id, currentPassword);
  const passwordHash = await bcrypt.hash(newPassword, await bcrypt.genSalt(10));
  // Ends every other session; this device carries on with the fresh token.
  const user = await userRepo.updateUser(id, { passwordHash, sessionVersion: { increment: 1 }, sessionEndReason: 'PASSWORD_CHANGED', sessionEndedAt: new Date() });
  return { message: 'Password changed. You are signed out on your other devices.', token: generateToken(user.id, user.role, user.sessionVersion) };
};

/**
 * A player deletes their own account (app-store rule: accounts made in the app can be
 * deleted in the app). Same deletion as an admin's. Owners and admins go through support,
 * because venues and the platform depend on those accounts.
 */
export const deleteOwnAccount = async (id, password) => {
  await checkPassword(id, password);
  await eraseAccount(id, {
    roles: ['USER'],
    select: { id: true },
    roleMessage: 'Owner and admin accounts are deleted through support. Contact us to close this account.',
  });
  return { message: 'Your account has been deleted.' };
};

/** Phone sign-in (players): send a code to the number. */
export const requestPhoneCode = (phone) => phoneOtp.requestCode(phone);

/** Phone sign-in: `{ session }` for an existing player, or `{ signupProof }` for a new number. */
export const verifyPhoneCode = (phone, code) => phoneOtp.verifyCode(phone, code, toSession);

/** Phone sign-in for a new number: create the player account and sign it in. */
export const completePhoneSignup = (body) => phoneOtp.completeSignup(body, { toSession, emailVerified: skipEmailVerification() });

/** Forgot password: email a code (same answer whether or not the account exists). */
export const requestPasswordReset = (email) => passwordReset.requestPasswordReset(email);

/** Forgot password: code + new password; signs in here and out everywhere else. */
export const resetPassword = (body) => passwordReset.resetPasswordWithCode(body, { toSession });
