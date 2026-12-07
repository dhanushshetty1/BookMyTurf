import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { plannedReminders, REMINDER_PREFIX, type ReminderData } from '../utils/reminders';
import { registerPushToken } from './pushNotifications';

// Game reminders as local notifications: scheduled on the phone from the player's bookings,
// so no push server is involved (server pushes are lib/pushNotifications.ts). Not on web.

const supported = Platform.OS === 'ios' || Platform.OS === 'android';
const CHANNEL_ID = 'game-reminders';

if (supported) {
  // Show a reminder even while the app is open.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

const ensureChannel = async () => {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: 'Game reminders', importance: AndroidImportance.HIGH });
};

const allowed = async () => (await Notifications.getPermissionsAsync()).granted;

/**
 * Ask once to send game reminders, at a moment it makes sense (right after a booking). Does
 * nothing when already decided and the phone won't ask again. Then schedules them.
 */
export async function askForGameReminders(bookings: any[] | undefined, userId?: string): Promise<void> {
  if (!supported) return;
  try {
    await ensureChannel(); // Android 13+ only shows the prompt once a channel exists
    const current = await Notifications.getPermissionsAsync();
    if (!current.granted && current.canAskAgain) {
      const asked = await Notifications.requestPermissionsAsync();
      // The same permission brings booking updates from the server.
      if (asked.granted && userId) void registerPushToken(userId, { force: true });
    }
    if (bookings) await syncGameReminders(bookings);
  } catch (error) {
    console.warn('Could not set up game reminders', error);
  }
}

let syncing: Promise<void> = Promise.resolve();

/**
 * Make the phone's scheduled reminders match the bookings: add missing ones, drop ones for
 * cancelled or changed games. `[]` (signed out) removes them all. Runs one sync at a time.
 */
export function syncGameReminders(bookings: any[]): Promise<void> {
  if (!supported) return Promise.resolve();
  syncing = syncing.then(async () => {
    try {
      const scheduled = (await Notifications.getAllScheduledNotificationsAsync()).filter((n) => n.identifier.startsWith(REMINDER_PREFIX));
      const wanted = bookings.length && (await allowed()) ? plannedReminders(bookings, Date.now()) : [];
      const wantedById = new Map(wanted.map((r) => [r.id, r]));
      const same = (n: Notifications.NotificationRequest) => {
        const r = wantedById.get(n.identifier);
        return Boolean(r && n.content.title === r.title && n.content.body === r.body && (n.content.data as any)?.fireAt === r.at);
      };
      const keep = new Set(scheduled.filter(same).map((n) => n.identifier));
      await Promise.all(scheduled.filter((n) => !keep.has(n.identifier)).map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
      if (!wanted.length) return;
      await ensureChannel();
      for (const r of wanted) {
        if (keep.has(r.id)) continue;
        await Notifications.scheduleNotificationAsync({
          identifier: r.id,
          content: { title: r.title, body: r.body, data: { ...r.data, fireAt: r.at } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: r.at, channelId: CHANNEL_ID },
        });
      }
    } catch (error) {
      console.warn('Could not update game reminders', error);
    }
  });
  return syncing;
}

/** What a tapped reminder asks for, or null for anything else. */
export function reminderFromResponse(response: Notifications.NotificationResponse | null | undefined): ReminderData | null {
  if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return null;
  if (!response.notification.request.identifier.startsWith(REMINDER_PREFIX)) return null;
  const data = response.notification.request.content.data as any;
  if (data?.kind === 'game') return { kind: 'game', bookingKey: String(data.bookingKey) };
  if (data?.kind === 'book-again' && data.turfId && data.courtId) return { kind: 'book-again', turfId: String(data.turfId), courtId: String(data.courtId), at: String(data.at || '') };
  return null;
}

export { supported as remindersSupported };
