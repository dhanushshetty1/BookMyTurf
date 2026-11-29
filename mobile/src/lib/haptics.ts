// Short haptic taps for booking actions. A nicety: failures (web, unsupported devices) are ignored.
import * as Haptics from 'expo-haptics';

const safe = (p: Promise<void>) => { p.catch(() => undefined); };

export const haptics = {
  /** Picking or unpicking a time, a court, a tab. */
  select: () => safe(Haptics.selectionAsync()),
  /** A booking or sign-in went through. */
  success: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Something needs attention (a time was taken, payment failed). */
  warning: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
