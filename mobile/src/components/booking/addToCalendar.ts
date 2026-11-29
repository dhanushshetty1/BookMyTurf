import { Linking } from 'react-native';
import { createEventInCalendarAsync } from 'expo-calendar/legacy';

export interface CalendarEventInput {
  title: string;
  start: Date;
  end: Date;
  location?: string;
  notes?: string;
}

/** "20261130T133000Z" for a Google Calendar link. */
const googleTime = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * Opens the phone's own "new event" screen filled in with the game (no calendar permission
 * needed). Where that is not available (e.g. Expo Go), opens a Google Calendar link instead.
 */
export async function addToCalendar({ title, start, end, location, notes }: CalendarEventInput): Promise<void> {
  try {
    await createEventInCalendarAsync({ title, startDate: start, endDate: end, location, notes });
  } catch {
    // Built by hand: React Native's URLSearchParams is incomplete.
    const query = Object.entries({
      action: 'TEMPLATE',
      text: title,
      dates: `${googleTime(start)}/${googleTime(end)}`,
      location,
      details: notes,
    })
      .filter((entry): entry is [string, string] => Boolean(entry[1]))
      .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
      .join('&');
    await Linking.openURL(`https://calendar.google.com/calendar/render?${query}`).catch(() => undefined);
  }
}
