// Deletes chats some time after their last message (LIMITS.retentionDays). Called from the
// background worker loop, which runs every few seconds; the purge itself runs at most hourly.
import { LIMITS } from './chat.config.js';
import { purgeOlderThan } from './chat.repo.js';
import { logger } from '../../core/config/logger.js';

const HOUR_MS = 3_600_000;
let lastRun = 0;

export const purgeOldChats = async (now = new Date()) => {
  if (now.getTime() - lastRun < HOUR_MS) return 0;
  lastRun = now.getTime();
  const removed = await purgeOlderThan(new Date(now.getTime() - LIMITS.retentionDays * 24 * HOUR_MS));
  if (removed) logger.info(`Deleted ${removed} assistant chat(s) older than ${LIMITS.retentionDays} days.`);
  return removed;
};
