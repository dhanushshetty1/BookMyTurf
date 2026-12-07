import express from 'express';
import { protect } from '../../core/middlewares/auth.middleware.js';
import { validateRequest } from '../../core/middlewares/validation.middleware.js';
import { createRateLimit } from '../../core/middlewares/rate-limit.middleware.js';
import { listMyMatches, shareMatch, syncMatch, watchMatch } from './live-match.controller.js';
import { shareMatchSchema, syncMatchSchema, watchMatchSchema } from './live-match.validation.js';

const router = express.Router();
const MINUTE = 60_000;
const byAccount = (req) => req.user.id;

// Watching checks every few seconds, so it skips the API's general per-IP read limit (a turf's
// Wi-Fi can put many viewers behind one IP) and has its own: a roomy per-IP cap checked before
// sign-in work, then a per-account cap (an app watching a match uses ~12 a minute).
const watchPerIp = createRateLimit({ name: 'watch-ip', windowMs: MINUTE, max: 1200 });
const watchPerAccount = createRateLimit({ name: 'watch-user', windowMs: MINUTE, max: 60, keyOf: byAccount });
// The scorer's phone waits about a second between uploads; this only stops a runaway client.
const uploadPerAccount = createRateLimit({ name: 'match-upload', windowMs: MINUTE, max: 120, keyOf: byAccount });

router.get('/watch/:code', watchPerIp, protect, watchPerAccount, validateRequest(watchMatchSchema), watchMatch);
router.get('/mine', protect, listMyMatches);
router.post('/', protect, uploadPerAccount, validateRequest(shareMatchSchema), shareMatch);
router.put('/:clientId', protect, uploadPerAccount, validateRequest(syncMatchSchema), syncMatch);

export default router;

/** Whether a request is a watch check (left out of the general per-IP read limit). */
export const isWatchRequest = (req) => req.method === 'GET' && req.path.startsWith('/live-matches/watch/');
