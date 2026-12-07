/** Labels and helpers shared by the owner and admin offer pages (same wording as the mobile app). */
import type { Offer, OfferInput, OfferKind, OfferStatus, Sport } from '../../services/offerService';

export const KIND_LABELS: Record<OfferKind, { label: string; help: string }> = {
  COUPON: { label: 'Coupon code', help: 'Players type a code at checkout.' },
  LOYALTY: { label: 'Loyalty reward', help: 'After every few played bookings, the next one is discounted.' },
  NEW_PLAYER: { label: 'New player', help: 'A player\'s first bookings are discounted automatically.' },
  HAPPY_HOURS: { label: 'Happy hours', help: 'Slots on chosen days and times are discounted automatically.' },
  LONG_BOOKING: { label: 'Longer booking', help: 'Bookings of several hours are discounted automatically.' },
};
export const KINDS = Object.keys(KIND_LABELS) as OfferKind[];

export const STATUS_LABELS: Record<OfferStatus, { label: string; tone: 'good' | 'warn' | 'bad' | 'info' | 'muted' }> = {
  ACTIVE: { label: 'Running', tone: 'good' },
  SCHEDULED: { label: 'Starts later', tone: 'info' },
  PAUSED: { label: 'Paused', tone: 'warn' },
  BLOCKED: { label: 'Paused by TurfArena', tone: 'bad' },
  EXPIRED: { label: 'Expired', tone: 'muted' },
  USED_UP: { label: 'Fully used', tone: 'muted' },
  ENDED: { label: 'Ended', tone: 'muted' },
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

/** India date (YYYY-MM-DD) of an instant, for date inputs. */
export const istDateInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10) : '');

/** A date input's day as an instant: the start of that India day, or (for an end date) the end of it. */
export const istDayToIso = (date: string, endOfDay = false) => {
  if (!date) return null;
  const start = new Date(`${date}T00:00:00+05:30`).getTime();
  return new Date(endOfDay ? start + 86_400_000 - 1 : start).toISOString();
};
