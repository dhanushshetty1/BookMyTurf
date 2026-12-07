import { z } from 'zod';

/** The phone's own match id (see newMatchId in the app). */
const clientId = z.string().regex(/^[a-z0-9]{6,40}$/i, 'Invalid match ID');
/** Identifies one upload's content, so a retried upload is recognised. */
const rev = z.string().trim().min(1).max(64);

/**
 * The phone's saved match. The server stores it without reading the cricket inside; the apps
 * check its shape before showing it. Only the frame is checked here.
 */
const state = z.looseObject({
  version: z.literal(1),
  id: z.string().max(40),
  match: z.looseObject({}),
});

/** Listing fields the phone works out from the match. */
const summary = z.object({
  title: z.string().max(80),
  turfName: z.string().max(120),
  status: z.enum(['live', 'done']),
  scoreLine: z.string().max(200),
  resultLine: z.string().max(200),
}).strict();

export const shareMatchSchema = z.object({
  body: z.object({
    clientId,
    bookingKey: z.string().uuid('Invalid booking'),
    rev,
    state,
    summary,
  }).strict(),
});

export const syncMatchSchema = z.object({
  params: z.object({ clientId }),
  body: z.object({
    baseVersion: z.number().int().min(1),
    rev,
    state,
    summary,
  }).strict(),
});

export const watchMatchSchema = z.object({
  params: z.object({ code: z.string().max(20) }),
  query: z.object({ since: z.coerce.number().int().min(0).optional() }),
});
