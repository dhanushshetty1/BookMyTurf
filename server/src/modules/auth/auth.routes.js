import express from 'express';
import {
  changePassword, completePhoneSignup, requestPasswordReset, resetPassword, deleteOwnAccount, getUserProfile, loginUser, registerUser, requestPhoneCode, resendEmailVerification, updateProfile,
  verifyEmail, verifyPhoneCode, savePushToken, removePushToken,
} from './auth.controller.js';
import { protect } from '../../core/middlewares/auth.middleware.js';
import { validateRequest } from '../../core/middlewares/validation.middleware.js';
import {
  changePasswordSchema, deleteOwnAccountSchema, passwordResetRequestSchema, passwordResetSchema, loginSchema, phoneCodeRequestSchema, phoneCodeVerifySchema, phoneSignupSchema, registerSchema,
  resendEmailVerificationSchema, updateProfileSchema, verifyEmailSchema, savePushTokenSchema, removePushTokenSchema,
} from './auth.validation.js';
import {
  emailVerificationRateLimit,
  emailVerificationResendRateLimit,
  loginRateLimit,
  passwordCheckRateLimit,
  passwordResetRateLimit,
  passwordResetRequestRateLimit,
  phoneCodeRequestRateLimit,
  phoneCodeVerifyRateLimit,
  registrationRateLimit
} from '../../core/middlewares/auth-rate-limit.middleware.js';

const router = express.Router();

router.post('/register', registrationRateLimit, validateRequest(registerSchema), registerUser);
router.post('/login', loginRateLimit, validateRequest(loginSchema), loginUser);
router.post('/verify-email', emailVerificationRateLimit, validateRequest(verifyEmailSchema), verifyEmail);
router.post('/resend-verification', emailVerificationResendRateLimit, validateRequest(resendEmailVerificationSchema), resendEmailVerification);
// Phone sign-in for players (codes are printed in the server console in development).
router.post('/phone/request', phoneCodeRequestRateLimit, validateRequest(phoneCodeRequestSchema), requestPhoneCode);
router.post('/phone/verify', phoneCodeVerifyRateLimit, validateRequest(phoneCodeVerifySchema), verifyPhoneCode);
router.post('/phone/signup', phoneCodeVerifyRateLimit, validateRequest(phoneSignupSchema), completePhoneSignup);
router.post('/forgot-password', passwordResetRequestRateLimit, validateRequest(passwordResetRequestSchema), requestPasswordReset);
router.post('/reset-password', passwordResetRateLimit, validateRequest(passwordResetSchema), resetPassword);
router.get('/profile', protect, getUserProfile);
router.patch('/profile', protect, validateRequest(updateProfileSchema), updateProfile);
// Both check the current password: limited per account and per IP against guessing.
router.post('/change-password', protect, passwordCheckRateLimit, validateRequest(changePasswordSchema), changePassword);
router.delete('/account', protect, passwordCheckRateLimit, validateRequest(deleteOwnAccountSchema), deleteOwnAccount);
// Push notifications: the app saves this phone's token, and removes it on sign-out (works without
// a session, which may already have ended; knowing a token only lets you silence that phone).
router.post('/push-token', protect, validateRequest(savePushTokenSchema), savePushToken);
router.post('/push-token/remove', validateRequest(removePushTokenSchema), removePushToken);

export default router;
