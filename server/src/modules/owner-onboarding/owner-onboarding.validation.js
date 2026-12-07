import { z } from 'zod';
import { phoneSchema } from '../../core/utils/phone.js';

export const ownerApplicationSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().max(254),
    phone: phoneSchema,
    turfName: z.string().trim().min(2).max(150),
    turfLocation: z.string().trim().min(2).max(250),
    message: z.string().trim().max(1000).optional(),
  }),
});

export const ownerApplicationStatusSchema = z.object({
  params: z.object({ id: z.string().uuid('Invalid application') }),
});

export const ownerInviteDetailsSchema = z.object({
  params: z.object({ token: z.string().min(40).max(100) }),
});

export const completeOwnerRegistrationSchema = z.object({
  body: z.object({
    token: z.string().min(40).max(100),
    password: z.string().min(8, 'Password must be at least 8 characters').max(64)
      .refine((password) => Buffer.byteLength(password, 'utf8') <= 72, 'Password is too long').optional(),
  }),
});
