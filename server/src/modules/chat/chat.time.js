// India time for the assistant: every date and time it reads or says is IST (UTC+5:30, no DST).

const IST_OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The instant shifted so its UTC fields read as India wall-clock time. */
const wall = (instant) => new Date(new Date(instant).getTime() + IST_OFFSET_MS);

/** "2026-12-03": the India calendar date of an instant. */
export const istDate = (instant) => wall(instant).toISOString().slice(0, 10);

/** "19:30": India time of day, 24-hour. */
export const istClock = (instant) => wall(instant).toISOString().slice(11, 16);

/** "7:30 PM". */
export const istTime = (instant) => {
  const w = wall(instant);
  const h = w.getUTCHours();
  const m = w.getUTCMinutes();
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/** "Tue 9 Dec". */
export const istDay = (instant) => {
  const w = wall(instant);
  return `${DAYS[w.getUTCDay()]} ${w.getUTCDate()} ${MONTHS[w.getUTCMonth()]}`;
};

/** "Tue 9 Dec, 7:00 PM – 8:00 PM" (a range on one day), or with the end's day when it differs. */
export const istRange = (start, end) => {
  const sameDay = istDate(start) === istDate(end);
  return `${istDay(start)}, ${istTime(start)} – ${sameDay ? '' : `${istDay(end)}, `}${istTime(end)}`;
};

/** "Wednesday 3 December 2026, 6:05 PM": the current time for the assistant's note. */
export const istLong = (instant) => {
  const w = wall(instant);
  return `${DAYS_LONG[w.getUTCDay()]} ${w.getUTCDate()} ${MONTHS_LONG[w.getUTCMonth()]} ${w.getUTCFullYear()}, ${istTime(instant)}`;
};

/** UTC start of the India day containing `instant`. */
export const istDayStart = (instant) => new Date(Date.parse(`${istDate(instant)}T00:00:00Z`) - IST_OFFSET_MS);

/** UTC instant of an India date ("2026-12-09") and minutes after midnight. */
export const istToUtc = (date, minutes = 0) => new Date(Date.parse(`${date}T00:00:00Z`) - IST_OFFSET_MS + minutes * 60_000);

/** Minutes after midnight of "19:30". */
export const clockMinutes = (clock) => {
  const [h, m] = clock.split(':').map(Number);
  return h * 60 + m;
};

/** Whether "2026-12-09" is a real calendar date. */
export const isRealDate = (date) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

/** Whole India days from `from`'s date to `date` (0 = same day, negative = before). */
export const daysFromToday = (date, from) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${istDate(from)}T00:00:00Z`)) / DAY_MS);
