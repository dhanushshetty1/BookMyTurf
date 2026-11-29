// Haptic taps for the scoring pad. Haptics are a nicety: failures (web, unsupported devices) are ignored.
import * as Haptics from 'expo-haptics';

const safe = (p: Promise<void>) => { p.catch(() => undefined); };

export const haptic = {
  /** Runs, extras, picking a player. */
  tap: () => safe(Haptics.selectionAsync()),
  /** Fours and sixes. */
  boundary: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  /** A wicket or the end of an innings. */
  wicket: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  undo: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
};
