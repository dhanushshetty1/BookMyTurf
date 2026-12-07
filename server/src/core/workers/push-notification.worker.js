import { sendPush } from '../services/push.service.js';
import {
  claimPushNotifications, deferPush, deliverableTokens, forgetPushTokens, forgetStalePushTokens, markPushSent,
} from '../services/push-outbox.repo.js';
import { logger } from '../../core/config/logger.js';

const TOKEN_SWEEP_MS = 60 * 60_000;
let lastSweep = 0;

export const processDuePushNotifications = async ({ send = sendPush } = {}) => {
  if (Date.now() - lastSweep > TOKEN_SWEEP_MS) {
    lastSweep = Date.now();
    await forgetStalePushTokens();
  }
  const notifications = await claimPushNotifications();
  for (const notification of notifications) {
    try {
      const tokens = await deliverableTokens(notification.userId);
      if (tokens.length) {
        const unregistered = await send(tokens, notification);
        await forgetPushTokens(unregistered);
      }
      await markPushSent(notification.id, tokens.length);
    } catch (error) {
      await deferPush(notification, error);
      logger.error('Push notification failed', error, { notificationId: notification.id });
    }
  }
  return notifications.length;
};
