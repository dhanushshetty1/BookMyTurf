import { z } from 'zod';
import { LIMITS } from './chat.config.js';

const id = z.string().uuid('Invalid id');

export const sendMessageSchema = z.object({
  body: z.object({
    conversationId: id.nullish(),
    text: z.string().trim().min(1, 'Type a message first.').max(LIMITS.maxInputChars, `Keep messages under ${LIMITS.maxInputChars} characters.`),
  }).strict(),
});

export const conversationSchema = z.object({ params: z.object({ id }) });

export const listSchema = z.object({
  query: z.object({ before: z.iso.datetime({ offset: true }).optional() }),
});

export const feedbackSchema = z.object({
  params: z.object({ id }),
  body: z.object({ feedback: z.enum(['UP', 'DOWN']).nullable() }).strict(),
});

const menuValue = z.union([z.string().max(120), z.number(), z.boolean()]);

/** A tap (`step` and `params`) or typed text (`text`, matched to a step on the server). */
export const menuSchema = z.object({
  body: z.union([
    z.object({
      step: z.string().regex(/^[a-z][a-zA-Z.]{0,39}$/, 'Unknown option'),
      params: z.record(z.string().max(30), menuValue).refine((p) => Object.keys(p).length <= 8, 'Too many details').default({}),
    }).strict(),
    z.object({
      text: z.string().trim().min(1, 'Type a message first.').max(LIMITS.maxInputChars, `Keep messages under ${LIMITS.maxInputChars} characters.`),
    }).strict(),
  ]),
});
