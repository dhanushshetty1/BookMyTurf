import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { authService } from '../services';

// Push notifications from the server: booking confirmed, game called off, refund sent or held
// up; owners also hear about each new booking. The phone's Expo push token is saved for the
// signed-in account and removed on sign-out. Needs a development or store build with an EAS
// project id (`eas init`); in Expo Go or without the id it quietly does nothing. Not on web.
// The same permission covers the game reminders (lib/reminders.ts).

export const pushSupported = Platform.OS === 'ios' || Platform.OS === 'android';

/** Must match PUSH_CHANNEL_ID on the server: Android drops pushes for a channel it doesn't have. */
const CHANNEL_ID = 'booking-updates';
const SAVED_KEY = 'turfarena.pushRegistration';
/** Report the token again at most this often when nothing changed (the server forgets silent phones). */
const REFRESH_MS = 24 * 60 * 60_000;

type Saved = { token: string; userId: string; at: number };

const ensureChannel = async () => {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(CHANNEL_ID, { name: 'Booking updates', importance: AndroidImportance.HIGH });
};

const projectId = (): string | undefined => Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;

const readSaved = async (): Promise<Saved | null> => {
  try { return JSON.parse((await AsyncStorage.getItem(SAVED_KEY)) || 'null'); } catch { return null; }
};

// Saving and removing run one at a time, so a quick sign-out and sign-in can't race.
let queue: Promise<void> = Promise.resolve();
const enqueue = (work: () => Promise<void>) => {
  queue = queue.then(work).catch((error) => console.warn('Push notification setup failed', error));
  return queue;
};

/**
 * Save this phone's push token for the signed-in account, when notifications are allowed.
 * `force` after a new sign-in (the server ignores phones not seen since sessions last ended).
 */
export function registerPushToken(userId: string, { force = false } = {}): Promise<void> {
  if (!pushSupported) return Promise.resolve();
  return enqueue(async () => {
    await ensureChannel();
    if (!(await Notifications.getPermissionsAsync()).granted) return;
    const id = projectId();
    if (!id) return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    const saved = await readSaved();
    if (!force && saved && saved.token === token && saved.userId === userId && Date.now() - saved.at < REFRESH_MS) return;
    await authService.savePushToken(token, Platform.OS as 'ios' | 'android');
    await AsyncStorage.setItem(SAVED_KEY, JSON.stringify({ token, userId, at: Date.now() } satisfies Saved));
  });
}

/** Sign-out: stop pushes to this phone. */
export function forgetPushToken(): Promise<void> {
  if (!pushSupported) return Promise.resolve();
  return enqueue(async () => {
    const saved = await readSaved();
    if (!saved) return;
    await authService.removePushToken(saved.token);
    await AsyncStorage.removeItem(SAVED_KEY);
  });
}

export type NotificationStatus = 'on' | 'off' | 'ask' | 'unsupported';

const readStatus = async (): Promise<NotificationStatus> => {
  if (!pushSupported) return 'unsupported';
  const permission = await Notifications.getPermissionsAsync();
  return permission.granted ? 'on' : permission.canAskAgain ? 'ask' : 'off';
};

/**
 * Ask to turn notifications on, or open the phone's settings when it won't ask again (and to
 * turn them off: apps can't do that themselves).
 */
export async function openNotificationChoice(userId: string | undefined): Promise<NotificationStatus> {
  const status = await readStatus();
  if (status === 'ask') {
    await ensureChannel(); // Android 13+ shows the prompt only once a channel exists
    await Notifications.requestPermissionsAsync();
    const next = await readStatus();
    if (next === 'on' && userId) void registerPushToken(userId, { force: true });
    return next;
  }
  if (status === 'on' || status === 'off') await Linking.openSettings();
  return status;
}

/** Whether notifications are on, kept fresh when the person comes back from the phone's settings. */
export function useNotificationStatus(): [NotificationStatus | null, () => void] {
  const [status, setStatus] = useState<NotificationStatus | null>(null);
  const refresh = useCallback(() => { readStatus().then(setStatus, () => setStatus('unsupported')); }, []);
  useEffect(() => {
    refresh();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => sub.remove();
  }, [refresh]);
  return [status, refresh];
}
