/** Labels and helpers for offers and refunds (same wording as the website's offerLabels.ts and refunds.ts). */
import type { CancelPreview, Offer, OfferInput, OfferKind, OfferStatus, Sport } from '../services/offers';
import { rupees } from './format';

export const KIND_LABELS: Record<OfferKind, { label: string; help: string }> = {
  COUPON: { label: 'Coupon code', help: 'Players type a code at checkout.' },
  LOYALTY: { label: 'Loyalty reward', help: 'After every few played bookings, the next one is discounted.' },
  NEW_PLAYER: { label: 'New player', help: 'A player\'s first bookings are discounted automatically.' },
  HAPPY_HOURS: { label: 'Happy hours', help: 'Slots on chosen days and times are discounted automatically.' },
  LONG_BOOKING: { label: 'Longer booking', help: 'Bookings of several hours are discounted automatically.' },
};
export const KINDS = Object.keys(KIND_LABELS) as OfferKind[];

export const STATUS_LABELS: Record<OfferStatus, { label: string; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }> = {
  ACTIVE: { label: 'Running', tone: 'success' },
  SCHEDULED: { label: 'Starts later', tone: 'info' },
  PAUSED: { label: 'Paused', tone: 'warning' },
  BLOCKED: { label: 'Paused by TurfArena', tone: 'danger' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
  USED_UP: { label: 'Fully used', tone: 'neutral' },
  ENDED: { label: 'Ended', tone: 'neutral' },
};

export const SPORTS: { value: Sport; label: string }[] = [
  { value: 'CRICKET', label: 'Cricket' }, { value: 'FOOTBALL', label: 'Football' }, { value: 'TENNIS', label: 'Tennis' },
  { value: 'PICKLEBALL', label: 'Pickleball' }, { value: 'BADMINTON', label: 'Badminton' },
];

export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "6:00 am" for minute 360 (1440 is midnight at the end of the day). */
export const clockLabel = (minute: number) => {
  if (minute === 1440) return '12:00 am (midnight)';
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};

/** Every half hour of the day, for the happy-hours time pickers. */
export const HALF_HOURS = Array.from({ length: 49 }, (_, i) => i * 30);

/**
 * Where a new offer's discount starts. Rs 101 rather than 100: a round price drops to one ending
 * in 99 (Rs 500 → Rs 399), which reads cheaper. Same on the website and the app.
 */
export const DEFAULT_DISCOUNT = { FLAT: 101, PERCENT: 10 } as const;

/** A new offer's starting values. */
export const blankOffer = (kind: OfferKind, turfId: string | null): OfferInput => ({
  kind, title: '', turfId, code: null, showCode: true, discountType: 'FLAT', discountValue: DEFAULT_DISCOUNT.FLAT, maxDiscount: null, minAmount: null,
  everyN: kind === 'LOYALTY' ? 10 : null, firstN: kind === 'NEW_PLAYER' ? 3 : null,
  daysOfWeek: kind === 'HAPPY_HOURS' ? [1, 2, 3, 4, 5] : [], startMinute: kind === 'HAPPY_HOURS' ? 360 : null, endMinute: kind === 'HAPPY_HOURS' ? 600 : null,
  minHours: kind === 'LONG_BOOKING' ? 2 : null, sports: [], startsAt: null, endsAt: null, totalLimit: null, perPlayerLimit: kind === 'COUPON' ? 1 : null, isActive: true,
});

/** The editable fields of a saved offer. */
export const inputOf = (offer: Offer): OfferInput => ({
  kind: offer.kind, title: offer.title, turfId: offer.turfId, code: offer.code, showCode: offer.showCode, discountType: offer.discountType,
  discountValue: offer.discountValue, maxDiscount: offer.maxDiscount, minAmount: offer.minAmount, everyN: offer.everyN, firstN: offer.firstN,
  daysOfWeek: offer.daysOfWeek, startMinute: offer.startMinute, endMinute: offer.endMinute, minHours: offer.minHours, sports: offer.sports,
  startsAt: offer.startsAt, endsAt: offer.endsAt, totalLimit: offer.totalLimit, perPlayerLimit: offer.perPlayerLimit, isActive: offer.isActive,
});

/** "12 uses" or "12 of 50 uses". */
export const usesLabel = (offer: Offer) => `${offer.uses.toLocaleString('en-IN')}${offer.totalLimit ? ` of ${offer.totalLimit.toLocaleString('en-IN')}` : ''} use${(offer.totalLimit || offer.uses) === 1 ? '' : 's'}`;

/** India date (YYYY-MM-DD) of an instant, for date fields. */
export const istDateKey = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10) : '');

/** A picked day as an instant: the start of that India day, or (for an end date) the end of it. */
export const istDayToIso = (date: string, endOfDay = false) => {
  if (!date) return null;
  const start = new Date(`${date}T00:00:00+05:30`).getTime();
  return new Date(endOfDay ? start + 86_400_000 - 1 : start).toISOString();
};

/** Typed codes are matched without spaces, dashes or case ("weekend 20" → "WEEKEND20"). */
export const cleanCode = (code: string) => code.replace(/[\s-]/g, '').toUpperCase();

/** What a player is told before cancelling: how much comes back. Null while unknown. */
export const refundLine = (preview: CancelPreview | null) => {
  if (!preview) return null;
  if (!preview.canCancel) return preview.reason;
  if (!preview.paid) return null;
  if (preview.refundPercent >= 100) return `You get your full ${rupees(preview.paid)} back.`;
  if (preview.refundPercent > 0) return `You get ${rupees(preview.refundAmount)} back (${preview.refundPercent}% of ${rupees(preview.paid)}), because it is close to the game.`;
  return `It is too close to the game for a refund: you will not get the ${rupees(preview.paid)} back.`;
};

/** Why refund steps cannot be saved, or ''. Same rules as the server: earlier cancelling never refunds less. */
export const refundStepsProblem = (steps: { hoursBefore: string; percent: string }[]) => {
  const parsed = steps.map((s) => ({ hours: Number(s.hoursBefore), percent: Number(s.percent) }));
  if (parsed.some((s, i) => steps[i].hoursBefore.trim() === '' || !Number.isFinite(s.hours) || s.hours < 0 || s.hours > 720 || !Number.isInteger(s.hours * 2))) return 'Hours must be 0 to 720, in half hours.';
  if (parsed.some((s, i) => steps[i].percent.trim() === '' || !Number.isInteger(s.percent) || s.percent < 0 || s.percent > 100)) return 'Refund percent must be a whole number from 0 to 100.';
  const sorted = [...parsed].sort((a, b) => b.hours - a.hours);
  if (sorted.some((s, i) => i > 0 && s.hours === sorted[i - 1].hours)) return 'Each step needs different hours.';
  if (sorted.some((s, i) => i > 0 && s.percent > sorted[i - 1].percent)) return 'Cancelling earlier must never refund less than cancelling later.';
  return '';
};
