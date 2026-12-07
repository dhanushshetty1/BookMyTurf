import { sendEmailNotification } from '../services/email.service.js';
import { claimEmailNotifications, deferEmailNotification, markEmailNotificationSent } from '../services/email-outbox.repo.js';
import { logger } from '../../core/config/logger.js';

export const processDueEmailNotifications = async () => {
  const notifications = await claimEmailNotifications();
  for (const notification of notifications) {
    try {
      const providerEmailId = await sendEmailNotification(notification);
      await markEmailNotificationSent(notification.id, providerEmailId);
    } catch (error) {
      await deferEmailNotification(notification, error);
      logger.error('Email notification failed', error, { notificationId: notification.id });
    }
  }
  return notifications.length;
};
