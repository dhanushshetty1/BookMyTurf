/**
 * Date/time helpers pinned to India Standard Time (UTC+05:30, no DST).
 * Implemented with plain arithmetic instead of Intl time zones, whose support
 * in Hermes differs between Android and iOS.
 */
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

type DateInput = string | Date | number | null | undefined;

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

const toDate = (input: DateInput): Date | null => {
  if (input === null || input === undefined || input === '') return null;
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? null : input;
  if (typeof input === 'string') {
    const m = DATE_ONLY.exec(input);
    // Date-only strings represent a calendar day in IST; anchor at noon IST.
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 6, 30));
  }
  const d = new Date(input);
  return Number.isNaN(d.getTime()) ? null : d;
};

/** Calendar parts of an instant as seen in IST. */
const istParts = (input: DateInput) => {
  const d = toDate(input);
  if (!d) return null;
  const shifted = new Date(d.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
};

/** "YYYY-MM-DD" in IST. */
export const toIsoDateKey = (input: DateInput): string => {
  if (typeof input === 'string' && DATE_ONLY.test(input)) return input;
  const p = istParts(input);
  return p ? `${p.year}-${pad(p.month + 1)}-${pad(p.day)}` : '';
};

/** "DD/MM/YYYY" */
export const formatDate = (input: DateInput): string => {
  const p = istParts(input);
  return p ? `${pad(p.day)}/${pad(p.month + 1)}/${p.year}` : '';
};

/** "Tue, 24 Nov" for reading (adds the year when it isn't this year). Inputs keep DD/MM/YYYY. */
export const formatDayLabel = (input: DateInput): string => {
  const p = istParts(input);
  if (!p) return '';
  const thisYear = istParts(Date.now())?.year;
  return `${DAYS[p.weekday]}, ${p.day} ${MONTHS[p.month]}${p.year !== thisYear ? ` ${p.year}` : ''}`;
};

/** "05 Jan 2026" */
export const formatDateLabel = (input: DateInput): string => {
  const p = istParts(input);
  return p ? `${pad(p.day)} ${MONTHS[p.month]} ${p.year}` : '';
};

export const formatDateTime = (input: DateInput): string => {
  const date = formatDateLabel(input);
  return date ? `${date}, ${formatTime(input as any)}` : '';
};

const twelveHour = (hours: number, minutes: number) => `${hours % 12 || 12}:${pad(minutes)} ${hours >= 12 ? 'PM' : 'AM'}`;

/** "HH:mm" or an instant -> "2:30 PM" (IST). */
export const formatTime = (input: string | Date | null | undefined): string => {
  if (!input) return '';
  if (typeof input === 'string' && /^\d{1,2}:\d{2}$/.test(input)) {
    const [h, m] = input.split(':').map(Number);
    return twelveHour(h, m);
  }
  const p = istParts(input);
  return p ? twelveHour(p.hour, p.minute) : '';
};

export const getHourInIndia = (input: DateInput): number => istParts(input)?.hour ?? Number.NaN;
/** Clock time "HH:mm" of an instant in IST, or '' when invalid (e.g. "19:00"). */
export const istClockTime = (input: DateInput): string => {
  const p = istParts(input);
  return p ? `${pad(p.hour)}:${pad(p.minute)}` : '';
};

export const todayIsoInIndia = (now = Date.now()) => toIsoDateKey(new Date(now));

/** Helpers for "YYYY-MM-DD" calendar keys. */
export const dayKeyWeekday = (key: string) => new Date(`${key}T00:00:00Z`).getUTCDay();
export const dayKeyDayName = (key: string) => DAYS[dayKeyWeekday(key)];
export const dayKeyLongName = (key: string) => DAYS_LONG[dayKeyWeekday(key)];
export const dayKeyMonth = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1] || '';
export const dayKeyDate = (key: string) => Number(key.slice(-2));
export const isWeekendKey = (key: string | null | undefined) => {
  if (!key) return false;
  const day = dayKeyWeekday(key);
  return day === 0 || day === 6;
};

/** Converts a JS Date picked on the device to its local calendar "YYYY-MM-DD". */
export const localDateToKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const keyToLocalDate = (key: string) => {
  const m = DATE_ONLY.exec(key);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
};
export const localTimeToHHmm = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`;
export const hhmmToLocalDate = (time: string) => {
  const d = new Date();
  const m = /^(\d{1,2}):(\d{2})$/.exec(time || '');
  d.setHours(m ? +m[1] : 9, m ? +m[2] : 0, 0, 0);
  return d;
};

export const rupees = (value: number | null | undefined) => `Rs ${Number(value || 0).toLocaleString('en-IN')}`;

export const slotTimeRange = (slot: any) => {
  if (!slot) return '';
  return `${formatTime(slot.startTimeUTC || slot.startTime)} - ${formatTime(slot.endTimeUTC || slot.endTime)}`;
};

export const sportLabel = (type?: string | null) => {
  if (!type) return '';
  return type.split('_').map((w) => w.charAt(0) + w.slice(1).toLowerCase()).join(' / ');
};

/** "Cricket · Court 2"; drops the court name when it only repeats the sport ("Cricket · Cricket"). */
export const courtCaption = (court: { type?: string | null; name?: string | null }, withName = true) => {
  const sport = sportLabel(court.type);
  const name = String(court.name || '').trim();
  return withName && name && name.toLowerCase() !== sport.toLowerCase() ? `${sport} · ${name}` : sport;
};
