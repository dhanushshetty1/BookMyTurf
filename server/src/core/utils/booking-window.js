// How far ahead players can see and book slots: today and the following days, India time
// (7 days in all unless the super admin changes it). Turf listings show this window; online
// bookings outside it are refused.
import { getPlatformSetting } from '../config/platform-settings.js';

const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Days in the window, today included. */
export const bookingWindowDays = () => getPlatformSetting('bookingWindowDays');

/** The end of today in India (the next IST midnight), as a UTC instant. */
export const endOfIstDay = (now) => {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - IST_OFFSET_MS);
};

/** A day in India ("2026-12-12") as the UTC instants it starts and ends at. */
export const istDayRange = (dateKey) => {
  const [year, month, day] = dateKey.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, day) - IST_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
};

/** The India date ("2026-12-12") of an instant. */
export const istDateKey = (instant) => new Date(new Date(instant).getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** The end of the players' booking window (midnight IST after its last day). */
export const bookingWindowEnd = (now) => new Date(endOfIstDay(now).getTime() + (bookingWindowDays() - 1) * DAY_MS);

/** A slot starting at `startTimeUTC` is within the window players may book. */
export const withinBookingWindow = (startTimeUTC, now) => new Date(startTimeUTC) < bookingWindowEnd(now);

export const bookingWindowMessage = () => `Slots can be booked up to ${bookingWindowDays()} days ahead.`;
