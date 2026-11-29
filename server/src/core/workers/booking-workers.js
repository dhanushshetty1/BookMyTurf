import { processExpiredPendingBookings } from '../../modules/booking/booking-expiry.worker.js';
import { processDueRefunds } from '../../modules/payment/refund.service.js';
import { processDueEmailNotifications } from './email-notification.worker.js';

let timer = null;
/** The pass in progress, so shutdown can wait for it instead of cutting a refund or email off mid-way. */
let current = null;

export const startBookingWorkers = () => {
  const intervalMs = Math.max(1_000, Number(process.env.BOOKING_WORKER_INTERVAL_MS) || 5_000);
  const run = () => {
    if (current) return current;
    current = (async () => {
      try {
        await processExpiredPendingBookings();
        await processDueRefunds();
        await processDueEmailNotifications();
      } catch (error) {
        console.error('Booking background worker failed:', error);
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
