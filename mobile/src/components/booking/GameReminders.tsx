import { useEffect } from 'react';
import { router } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useAppSelector } from '../../store';
import { bookingsResource, useResource } from '../../lib/appData';
import { reminderFromResponse, remindersSupported, syncGameReminders } from '../../lib/reminders';

/**
 * Keeps game reminders in step with the player's bookings (cleared on sign-out) and opens the
 * right screen when one is tapped: the game reminder opens Bookings (entry pass, directions),
 * "Play again at 7:00 PM?" opens booking on that court with that time picked.
 * Renders nothing; mounted once in the root layout.
 */
function NativeGameReminders() {
  const user = useAppSelector((s) => s.auth.user);
  // Read only: Home and Bookings already fetch these.
  const bookings = useResource(user ? bookingsResource(user.id) : null, { fetch: false }).data?.bookings;

  useEffect(() => {
    if (!user) void syncGameReminders([]);
    else if (bookings) void syncGameReminders(bookings);
  }, [user, bookings]);

  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const reminder = reminderFromResponse(response);
    if (!reminder) return;
    Notifications.clearLastNotificationResponse();
    if (reminder.kind === 'game') router.navigate('/account');
    else router.push({ pathname: '/turf/[id]/book', params: { id: reminder.turfId, courtId: reminder.courtId, at: reminder.at } });
  }, [response]);

  return null;
}

export const GameReminders = remindersSupported ? NativeGameReminders : () => null;
