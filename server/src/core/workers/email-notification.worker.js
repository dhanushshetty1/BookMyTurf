import { sendEmailNotification } from '../services/email.service.js';
import { claimEmailNotifications, deferEmailNotification, markEmailNotificationSent } from '../services/email-outbox.repo.js';

export const processDueEmailNotifications = async () => {
  const notifications = await claimEmailNotifications();
  for (const notification of notifications) {
    try {
      const providerEmailId = await sendEmailNotification(notification);
      await markEmailNotificationSent(notification.id, providerEmailId);
    } catch (error) {
      await deferEmailNotification(notification, error);
      console.error(`Email notification ${notification.id} failed:`, error.message);
    }
  }
  return notifications.length;
};
