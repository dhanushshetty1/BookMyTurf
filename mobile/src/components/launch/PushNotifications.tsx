import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useAppSelector } from '../../store';
import { forgetPushToken, pushSupported, registerPushToken } from '../../lib/pushNotifications';
import { REMINDER_PREFIX } from '../../utils/reminders';
import { pushTarget } from '../../utils/pushTarget';

/**
 * Keeps this phone's push token in step with who is signed in (saved after sign-in and on
 * launch, removed on sign-out) and opens the right screen when a server push is tapped:
 * players go to Bookings, owners to Bookings with the entry code looked up.
 * Renders nothing; mounted once in the root layout. Game reminders are handled by GameReminders.
 */
function NativePushNotifications() {
  const hydrated = useAppSelector((s) => s.auth.hydrated);
  const userId = useAppSelector((s) => s.auth.user?.id);
  const sessionToken = useAppSelector((s) => s.auth.user?.token);
  const signedInBefore = useRef(false);

  // A new session (sign-in, password change) reports the token at once; launch reports it when due.
  useEffect(() => {
    if (!hydrated) return;
    if (userId) {
      void registerPushToken(userId, { force: signedInBefore.current });
      signedInBefore.current = true;
    } else if (signedInBefore.current) {
      void forgetPushToken();
      signedInBefore.current = false;
    }
  }, [hydrated, userId, sessionToken]);

  // Turned on in the phone's settings meanwhile: pick it up when the app comes back.
  useEffect(() => {
    if (!userId) return undefined;
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') void registerPushToken(userId); });
    return () => sub.remove();
  }, [userId]);

  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response || response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    if (response.notification.request.identifier.startsWith(REMINDER_PREFIX)) return;
    const target = pushTarget(response.notification.request.content.data);
    if (!target) return;
    Notifications.clearLastNotificationResponse();
    if (target.kind === 'bookings') router.navigate('/account');
    else router.push({ pathname: '/owner', params: { section: target.section, n: String(Date.now()), ...(target.code ? { code: target.code } : {}) } });
  }, [response]);

  return null;
}

export const PushNotifications = pushSupported ? NativePushNotifications : () => null;
