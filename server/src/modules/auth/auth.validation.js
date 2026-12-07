import { z } from 'zod';
import { phoneSchema } from '../../core/utils/phone.js';

const newPasswordSchema = z.string()
  .min(8, 'Password must be at least 8 characters')
  .max(64, 'Password must be at most 64 characters')
  .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, 'Password is too long');

export const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name must be at most 100 characters'),
    email: z.string().trim().email('Invalid email address'),
    password: newPasswordSchema,
    role: z.literal('USER').optional(),
    phone: phoneSchema,
  }),
});

export const loginSchema = z.object({
  body: z.object({
    email: z.string().trim().email('Invalid email address'),
    // Existing accounts may still use the previous policy; new-password
    // requirements belong on registration and password-creation flows.
    password: z.string().min(1, 'Password is required').max(128),
  }),
});

export const verifyEmailSchema = z.object({
  body: z.object({
    email: z.string().trim().email('Invalid email address').max(254),
    code: z.string().regex(/^\d{6}$/, 'Enter the six-digit code from your email'),
  }).strict(),
});

export const resendEmailVerificationSchema = z.object({
  body: z.object({ email: z.string().trim().email('Invalid email address').max(254) }).strict(),
});

/** Forgot password: ask for a code, then use it to set a new password. */
export const passwordResetRequestSchema = z.object({
  body: z.object({ email: z.string().trim().email('Invalid email address').max(254) }).strict(),
});

export const passwordResetSchema = z.object({
  body: z.object({
    email: z.string().trim().email('Invalid email address').max(254),
    code: z.string().regex(/^\d{6}$/, 'Enter the six-digit code from your email'),
    newPassword: newPasswordSchema,
  }).strict(),
});

/** A player edits their own name and phone (email changes are not offered). */
export const updateProfileSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name must be at most 100 characters').optional(),
    phone: phoneSchema.optional(),
  }).strict().refine((body) => body.name !== undefined || body.phone !== undefined, 'Nothing to update'),
});

export const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Enter your current password').max(128),
    newPassword: newPasswordSchema,
  }).strict().refine((body) => body.currentPassword !== body.newPassword, {
    message: 'Choose a password different from the current one', path: ['newPassword'],
  }),
});

/** Deleting your own account needs your password, so a borrowed phone can't do it. */
export const deleteOwnAccountSchema = z.object({
  body: z.object({ password: z.string().min(1, 'Enter your password').max(128) }).strict(),
});

/** Phone sign-in: ask for a code, check it, and (new number) finish with name and email. */
export const phoneCodeRequestSchema = z.object({
  body: z.object({ phone: phoneSchema }).strict(),
});

export const phoneCodeVerifySchema = z.object({
  body: z.object({
    phone: phoneSchema,
    code: z.string().regex(/^\d{6}$/, 'Enter the six-digit code we sent you'),
  }).strict(),
});

export const phoneSignupSchema = z.object({
  body: z.object({
    signupProof: z.string().min(10).max(2000),
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100, 'Name must be at most 100 characters'),
    email: z.string().trim().email('Invalid email address').max(254),
  }).strict(),
});

const expoPushTokenSchema = z.string().trim().max(200).regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/, 'Not a push token');

/** The app saves this phone's push token after launch and sign-in. */
export const savePushTokenSchema = z.object({
  body: z.object({
    token: expoPushTokenSchema,
    platform: z.enum(['ios', 'android']),
  }).strict(),
});

/** Sign-out: stop pushes to this phone. No login needed (the session may already be gone). */
export const removePushTokenSchema = z.object({
  body: z.object({ token: expoPushTokenSchema }).strict(),
});
