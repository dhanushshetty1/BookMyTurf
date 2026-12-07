import { processExpiredPendingBookings } from '../../modules/booking/booking-expiry.worker.js';
import { processDueRefunds } from '../../modules/payment/refund.service.js';
import { processDueEmailNotifications } from './email-notification.worker.js';
import { processDuePushNotifications } from './push-notification.worker.js';
import { purgeOldChats } from '../../modules/chat/chat.retention.js';
import { logger } from '../../core/config/logger.js';

const JOBS = [
  ['expired holds', processExpiredPendingBookings],
  ['refunds', processDueRefunds],
  ['emails', processDueEmailNotifications],
  ['push notifications', processDuePushNotifications],
  ['old chats', purgeOldChats],
];

let timer = null;
/** The pass in progress, so shutdown can wait for it instead of cutting a refund or email off mid-way. */
let current = null;

export const startBookingWorkers = () => {
  const intervalMs = Math.max(1_000, Number(process.env.BOOKING_WORKER_INTERVAL_MS) || 5_000);
  const run = () => {
    if (current) return current;
    current = (async () => {
      try {
        // Each job on its own: one failing (say, the push service is down) doesn't hold up the rest.
        for (const [name, job] of JOBS) {
          try {
            await job();
          } catch (error) {
            logger.error(`Background worker "${name}" failed`, error);
          }
        }
      } finally {
        current = null;
      }
    })();
    return current;
  };
  void run();
  timer = setInterval(run, intervalMs);
  return timer;
};

/** Stops scheduling new passes and resolves once the pass in progress (if any) has finished. */
export const stopBookingWorkers = async () => {
  if (timer) clearInterval(timer);
  timer = null;
  await current;
};
