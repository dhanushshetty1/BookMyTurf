/**
 * Words for the owner moments ("Booked in" after a walk-in, "Live now" after a new offer): the
 * receipt a venue sends a walk-in, the offer's big line and its share message. The app has the
 * same file (mobile/src/utils/ownerMoments.ts).
 */
import { formatDayLabel } from './formatDate';
import { formatTime } from './formatTime';
import { rupees } from './money';

/** "Ravi Kumar" → "RK". */
export const initialsOf = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]?.toUpperCase() || '').join('') || '?';

/** "9876544821" → "98•• ••4821": enough to check it, not to read out at the desk. */
export const maskPhone = (phone: string | null | undefined) => {
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  return digits.length === 10 ? `${digits.slice(0, 2)}•• ••${digits.slice(-4)}` : '';
};

type WalkInLike = {
  bookingCode?: string | null;
  guestName?: string | null;
  totalAmount?: number;
  bookingType?: 'FULL' | 'HALF';
  turf?: { name?: string | null } | null;
  court?: { name?: string | null } | null;
  slot?: { startTimeUTC: string; endTimeUTC: string } | null;
};

/** The receipt the venue sends a walk-in customer (WhatsApp, SMS…). */
export const walkInReceipt = (w: WalkInLike) => [
  `${w.turf?.name || 'TurfArena'}: booking receipt`,
  `${w.guestName || 'Walk-in'}`,
  `${w.court?.name || 'Court'}${w.bookingType === 'HALF' ? ' (half court)' : ''}, ${formatDayLabel(w.slot?.startTimeUTC)} ${w.slot ? `${formatTime(w.slot.startTimeUTC)}–${formatTime(w.slot.endTimeUTC)}` : ''}`,
  `Amount: ${rupees(w.totalAmount)} (pay at the venue)`,
  w.bookingCode ? `Booking code: ${w.bookingCode}` : null,
].filter(Boolean).join('\n');

type OfferLike = {
  title?: string;
  discountType: 'FLAT' | 'PERCENT';
  discountValue: number;
  summary: string;
  code?: string | null;
  showCode?: boolean;
  venue?: { name?: string | null } | null;
};

/** The offer's big line: "20% off" or "Rs 200 off". */
export const offerBig = (o: OfferLike) => (o.discountType === 'PERCENT' ? `${o.discountValue}% off` : `${rupees(o.discountValue)} off`);

/** What the owner shares to tell players about a new offer. */
export const offerShareText = (o: OfferLike, webUrl: string) => [
  `${o.title || offerBig(o)}${o.venue?.name ? ` at ${o.venue.name}` : ''}: ${o.summary}.`,
  o.code ? `Use code ${o.code} at checkout.` : null,
  `Book on TurfArena${webUrl ? `: ${webUrl}` : '.'}`,
].filter(Boolean).join(' ');
